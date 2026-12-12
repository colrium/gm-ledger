import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { AnalysisOrigin } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { withoutAccountSecret } from '../common/public-account';
import { EngineService } from '../engine/engine.service';
import { clocksByFen } from './clocks';
import { AnalysisEventsService } from './analysis-events.service';
import { GamesService } from '../games/games.service';
import { AnalysisQueueService } from './analysis-queue.service';
import { ProgressService } from '../progress/progress.service';
import { FAILED_RUN_RESET, isStaleRun } from './run-state';
import { AnalysisCancelledError } from '../common/analysis-cancelled.error';
import { ReviewService } from '../review/review.service';

@Injectable()
export class AnalysisService {
  private readonly logger = new Logger(AnalysisService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: EngineService,
    private readonly games: GamesService,
    private readonly queue: AnalysisQueueService,
    private readonly events: AnalysisEventsService,
    private readonly progress: ProgressService,
    // Optional so the service's own specs (and any caller without the review
    // module) still construct it; card creation is best effort either way.
    @Optional() private readonly review?: ReviewService,
  ) {}

  /** Queue a game for analysis (creates a PENDING record). */
  async enqueue(
    gameId: string,
    depth = 16,
    userId?: string,
    origin: AnalysisOrigin = 'GAME',
  ) {
    const game = await this.games.findOne(gameId);
    this.assertOwner(game, userId);
    return this.prisma.gameAnalysis.create({
      data: {
        gameId: game.id,
        userId: this.runOwner(game, userId),
        depth,
        origin,
        status: 'PENDING',
      },
    });
  }

  /**
   * Start a run in the background and return immediately with the stored row
   * (PENDING, or an already in-flight RUNNING row). Callers follow it through
   * `GET /api/analysis/:gameId` or the `game:{gameId}` socket room instead of
   * holding a request open for the length of a full-game engine search.
   */
  async start(
    gameId: string,
    depth = 16,
    userId?: string,
    origin: AnalysisOrigin = 'GAME',
  ) {
    const game = await this.games.findOne(gameId);
    this.assertOwner(game, userId);

    const existing = await this.prisma.gameAnalysis.findUnique({
      where: { gameId },
    });
    if (
      existing &&
      (existing.status === 'PENDING' || existing.status === 'RUNNING') &&
      !isStaleRun(existing.status, existing.updatedAt)
    ) {
      // Already queued or running: the queue coalesces per game, so there is
      // nothing to start and the caller should follow this row.
      return existing;
    }

    const queued = existing
      ? await this.prisma.$transaction(async (tx) => {
          // A queued/running row must not carry the previous run's move rows:
          // GET returns `moves`, and a client should never see an old review
          // under a status that says the new one has not finished.
          await tx.moveAnalysis.deleteMany({
            where: { analysisId: existing.id },
          });
          return tx.gameAnalysis.update({
            where: { id: existing.id },
            data: {
              status: 'PENDING',
              depth,
              origin,
              // The previous run's numbers belong to a run that is no longer
              // the current answer; a fresh one replaces them (or fails
              // honestly).
              completedAt: null,
              accuracyWhite: null,
              accuracyBlack: null,
              ratingWhite: null,
              ratingBlack: null,
              blunderCount: 0,
              mistakeCount: 0,
              inaccuracyCount: 0,
            },
          });
        })
      : await this.prisma.gameAnalysis.create({
          data: {
            gameId: game.id,
            userId: this.runOwner(game, userId),
            depth,
            origin,
            status: 'PENDING',
          },
        });

    // Tell open review panels that the run is queued. This is a courtesy
    // event: the row remains the source of truth, and a client that missed it
    // still reads PENDING from GET /api/analysis/:gameId.
    this.events.emitQueued(gameId, depth);

    // Deliberately not awaited: the HTTP response is the queue receipt, and a
    // background failure is recorded on the row by runInner's catch path.
    void this.queue
      .enqueue(gameId, (signal) =>
        this.runInner(gameId, depth, userId, signal, origin),
      )
      .catch((err) =>
        this.logger.warn(
          `Background analysis for game ${gameId} failed: ${(err as Error).message}`,
        ),
      );

    return queued;
  }

  /** Start several games at once (bounded by the controller DTO). */
  async startMany(gameIds: string[], depth = 16, userId?: string) {
    const analyses: { gameId: string; status: string }[] = [];
    for (const gameId of gameIds) {
      const row = await this.start(gameId, depth, userId);
      analyses.push({ gameId, status: row.status });
    }
    return { queued: analyses.length, analyses };
  }

  /**
   * Run analysis for a game and wait for the result (used by tests and any
   * caller that genuinely needs the finished row).
   * Jobs are serialized through the in-process queue and coalesced per
   * gameId; progress streams to the `game:{gameId}` socket room.
   */
  async run(
    gameId: string,
    depth = 16,
    userId?: string,
    origin: AnalysisOrigin = 'GAME',
  ) {
    return this.queue.enqueue(gameId, (signal) =>
      this.runInner(gameId, depth, userId, signal, origin),
    );
  }

  /** Cancel the in-flight run for a game, if there is one. */
  async cancel(gameId: string, userId?: string) {
    const game = await this.games.findOne(gameId);
    this.assertOwner(game, userId);
    return { cancelled: this.queue.cancel(gameId) };
  }

  private async runInner(
    gameId: string,
    depth: number,
    userId?: string,
    signal?: AbortSignal,
    origin: AnalysisOrigin = 'GAME',
  ) {
    const game = await this.games.findOne(gameId);
    this.assertOwner(game, userId);
    // A shared game is stored against whoever started the run; its own row is
    // reused (and re-run) by any user, so the queue still coalesces per game.
    const owner = this.runOwner(game, userId);
    const sanMoves = this.games.sanMoves(game);

    const existing = await this.prisma.gameAnalysis.findUnique({
      where: { gameId },
    });
    const analysis =
      existing ??
      (await this.prisma.gameAnalysis.create({
        data: {
          gameId,
          userId: owner,
          depth,
          status: 'RUNNING',
        },
      }));

    	    await this.prisma.gameAnalysis.update({
	      where: { id: analysis.id },
	      data: { status: 'RUNNING', depth, origin },
	    });

	    try {
	      // A queue receipt is not progress: emit 0/total once the worker has
	      // actually started so the panel can distinguish waiting from running.
	      this.events.emitRunning(gameId, sanMoves.length);
	      const result = await this.engine.analyseSanMoves(sanMoves, depth, {
        signal,
        onProgress: (done, total) =>
          this.events.emitProgress(gameId, done, total),
        clockByFen: clocksByFen(game.pgn),
      });

      const completed = await this.prisma.$transaction(async (tx) => {
        await tx.moveAnalysis.deleteMany({ where: { analysisId: analysis.id } });
        await tx.moveAnalysis.createMany({
          data: result.moves.map((m) => ({
            analysisId: analysis.id,
            ply: m.ply,
            san: m.san,
            bestMove: m.bestMove || null,
            playedUci: m.playedUci || null,
            pv: m.pv?.join(' ') ?? null,
            fenBefore: m.fenBefore,
            evalBefore: m.evalBefore,
            evalAfter: m.evalAfter,
            centipawnLoss: m.centipawnLoss,
            classification: m.classification,
            explanation: m.explanation || null,
            clockMs: m.clockMs ?? null,
	          })),
        });

        return tx.gameAnalysis.update({
          where: { id: analysis.id },
          data: {
            status: 'COMPLETED',
            engineVersion: result.engineVersion,
            accuracyWhite: result.accuracyWhite,
            accuracyBlack: result.accuracyBlack,
            ratingWhite: result.ratingWhite,
            ratingBlack: result.ratingBlack,
            blunderCount: result.blunderCount,
            mistakeCount: result.mistakeCount,
            inaccuracyCount: result.inaccuracyCount,
            completedAt: new Date(),
          },
        });
      });

      this.events.emitComplete(gameId, completed);
      // A bot build reads a rival's public games from the bot archive. It
      // must not write the player's own progress row or review queue from
      // those games, so only a run over the player's own archive rolls up.
      if (origin === 'GAME') {
        // A completed review is the moment the user has real numbers to
        // chart. Best-effort and not awaited: the queue must not wait on (or
        // fail because of) the dashboard rollup. The game's day is passed so
        // only the row it affects is rebuilt, not the whole archive.
        void this.progress.snapshotAfterChange(owner, game.playedAt);
        // A completed review is also the moment its mistakes become a review
        // queue. Best effort: a card failure must not fail the run.
        void this.review?.captureFromAnalysis(analysis.id).catch((err) =>
          this.logger.warn(
            `Review cards for analysis ${analysis.id} failed: ${(err as Error).message}`,
          ),
        );
      }
      return completed;
    } catch (err) {
      // A stopped run must stand on its own: drop the previous run's move rows
      // and aggregates, otherwise the row says FAILED/CANCELLED while still
      // carrying numbers from a run that is no longer the current answer.
      await this.prisma.$transaction([
        this.prisma.moveAnalysis.deleteMany({
          where: { analysisId: analysis.id },
        }),
        this.prisma.gameAnalysis.update({
          where: { id: analysis.id },
          data:
            err instanceof AnalysisCancelledError
              ? { ...FAILED_RUN_RESET, status: 'CANCELLED' }
              : FAILED_RUN_RESET,
        }),
      ]);
      if (err instanceof AnalysisCancelledError) {
	        this.events.emitCancelled(gameId);
	      } else {
	        // Do not send engine internals to the browser; the stored row carries
	        // the honest FAILED status and the panel can offer a retry.
	        this.events.emitFailed(gameId, 'Analysis failed. Try again.');
	      }
	      throw err;
    }
  }

  async findOne(gameId: string, userId?: string) {
    const include = {
      moves: { orderBy: { ply: 'asc' as const } },
      game: { include: { account: true } },
    };
    let analysis = await this.prisma.gameAnalysis.findUnique({
      where: { gameId },
      include,
    });
    if (!analysis) throw new NotFoundException(`No analysis for game ${gameId}`);
    this.assertOwner(analysis.game, userId);
    // The process that owned this run is gone. Fail it on read, so a killed
    // run stops announcing itself as "still running" and the next run is a
    // clean retry instead of coalescing onto a dead job.
    if (isStaleRun(analysis.status, analysis.updatedAt)) {
      analysis = await this.prisma.gameAnalysis.update({
        where: { id: analysis.id },
        data: FAILED_RUN_RESET,
        include,
      });
    }
    // Nested game.account is echoed to the client — never with its token.
    return {
      ...analysis,
      game: {
        ...analysis.game,
        account: withoutAccountSecret(analysis.game.account),
      },
    };
  }

  /** Move-level breakdown for charts (eval graph + classification per ply). */
  async moveBreakdown(gameId: string, userId?: string) {
    const analysis = await this.findOne(gameId, userId);
    return analysis.moves.map((m) => ({
      ply: m.ply,
      san: m.san,
      eval: m.evalAfter,
      centipawnLoss: m.centipawnLoss,
      classification: m.classification,
    }));
  }

  /**
   * Reject another user's game. A shared archive (`account.userId === null`)
   * is readable by every signed-in user, which is how a bot build analyses
   * the public games it imported for a rival.
   */
  private assertOwner(
    game: { account: { userId: string | null } },
    userId: string | undefined,
  ) {
    if (userId && game.account.userId && game.account.userId !== userId) {
      throw new ForbiddenException('Cross-user access is not allowed');
    }
  }

  /**
   * The owner a run is stored under: the game's account owner, or the caller
   * for a shared (ownerless) archive. `assertOwner` already accepted the
   * game, so this only fails when a shared game has no caller.
   */
  private runOwner(
    game: { account: { userId: string | null } },
    userId: string | undefined,
  ): string {
    const owner = game.account.userId ?? userId;
    if (!owner) throw new ForbiddenException('Sign in to analyse a shared game');
    return owner;
  }
}
