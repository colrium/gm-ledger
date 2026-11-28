import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { withoutAccountSecret } from '../common/public-account';
import { EngineService } from '../engine/engine.service';
import { EngineGateway } from '../engine/engine.gateway';
import { GamesService } from '../games/games.service';
import { AnalysisQueueService } from './analysis-queue.service';

@Injectable()
export class AnalysisService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: EngineService,
    private readonly games: GamesService,
    private readonly queue: AnalysisQueueService,
    private readonly gateway: EngineGateway,
  ) {}

  /** Queue a game for analysis (creates a PENDING record). */
  async enqueue(gameId: string, depth = 16, userId?: string) {
    const game = await this.games.findOne(gameId);
    this.assertOwner(game, userId);
    return this.prisma.gameAnalysis.create({
      data: {
        gameId: game.id,
        userId: game.account.userId,
        depth,
        status: 'PENDING',
      },
    });
  }

  /**
   * Run analysis for a game and persist per-move + aggregate results.
   * Jobs are serialized through the in-process queue and coalesced per
   * gameId; progress streams to the `game:{gameId}` socket room.
   */
  async run(gameId: string, depth = 16, userId?: string) {
    return this.queue.enqueue(gameId, () => this.runInner(gameId, depth, userId));
  }

  private async runInner(gameId: string, depth: number, userId?: string) {
    const game = await this.games.findOne(gameId);
    this.assertOwner(game, userId);
    const sanMoves = this.games.sanMoves(game);

    const existing = await this.prisma.gameAnalysis.findUnique({
      where: { gameId },
    });
    const analysis =
      existing ??
      (await this.prisma.gameAnalysis.create({
        data: {
          gameId,
          userId: game.account.userId,
          depth,
          status: 'RUNNING',
        },
      }));

    await this.prisma.gameAnalysis.update({
      where: { id: analysis.id },
      data: { status: 'RUNNING', depth },
    });

    try {
      const result = await this.engine.analyseSanMoves(sanMoves, depth, {
        onProgress: (done, total) =>
          this.gateway.emitProgress(gameId, done, total),
      });

      const completed = await this.prisma.$transaction(async (tx) => {
        await tx.moveAnalysis.deleteMany({ where: { analysisId: analysis.id } });
        await tx.moveAnalysis.createMany({
          data: result.moves.map((m) => ({
            analysisId: analysis.id,
            ply: m.ply,
            san: m.san,
            uci: m.uci,
            fenBefore: m.fenBefore,
            evalBefore: m.evalBefore,
            evalAfter: m.evalAfter,
            centipawnLoss: m.centipawnLoss,
            classification: m.classification,
          })),
        });

        return tx.gameAnalysis.update({
          where: { id: analysis.id },
          data: {
            status: 'COMPLETED',
            accuracyWhite: result.accuracyWhite,
            accuracyBlack: result.accuracyBlack,
            blunderCount: result.blunderCount,
            mistakeCount: result.mistakeCount,
            inaccuracyCount: result.inaccuracyCount,
            completedAt: new Date(),
          },
        });
      });

      this.gateway.emitComplete(gameId, completed);
      return completed;
    } catch (err) {
      // A failed run must stand on its own: drop the previous run's move rows
      // and aggregates, otherwise the row says FAILED while still carrying
      // numbers from a run that is no longer the current answer.
      await this.prisma.$transaction([
        this.prisma.moveAnalysis.deleteMany({
          where: { analysisId: analysis.id },
        }),
        this.prisma.gameAnalysis.update({
          where: { id: analysis.id },
          data: {
            status: 'FAILED',
            accuracyWhite: null,
            accuracyBlack: null,
            blunderCount: 0,
            mistakeCount: 0,
            inaccuracyCount: 0,
            completedAt: null,
          },
        }),
      ]);
      throw err;
    }
  }

  async findOne(gameId: string, userId?: string) {
    const analysis = await this.prisma.gameAnalysis.findUnique({
      where: { gameId },
      include: { moves: { orderBy: { ply: 'asc' } }, game: { include: { account: true } } },
    });
    if (!analysis) throw new NotFoundException(`No analysis for game ${gameId}`);
    this.assertOwner(analysis.game, userId);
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

  private assertOwner(
    game: { account: { userId: string } },
    userId: string | undefined,
  ) {
    if (userId && game.account.userId !== userId) {
      throw new ForbiddenException('Cross-user access is not allowed');
    }
  }
}
