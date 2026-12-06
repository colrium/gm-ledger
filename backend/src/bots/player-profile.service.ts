import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Chess } from 'chess.js';
import { Prisma } from '@prisma/client';
import { AnalysisService } from '../analysis/analysis.service';
import { PrismaService } from '../prisma/prisma.service';
import { StockfishService } from '../engine/stockfish.service';
import { PlatformsService } from '../platforms/platforms.service';
import type { PlatformName } from '../platforms/platforms.types';
import { SHARED_SCOPE } from '../common/scope';
import type { BotMove, PublicBot } from './bots.service';
import {
  MAX_PROFILE_GAMES,
  MIN_PROFILE_GAMES,
  OPENING_PLIES,
  PROFILE_ANALYSIS_DEPTH,
  PROFILE_ANALYSIS_POLL_MS,
  PROFILE_IMPORT_GAMES,
  PROFILE_ANALYSIS_WAIT_MS,
  RIVAL_ANALYSIS_LIMIT,
  buildProfile,
  phaseForPly,
  pickCandidate,
  pickOpeningSan,
  plyFromFen,
  sampleLoss,
  type ProfileLossTable,
  type ProfileOpeningNode,
} from './player-profile';
import { applyUci } from './uci';

export const PROFILE_BOT_PREFIX = 'profile:';

/** Search settings for a mimic bot: cheap, because it is play, not analysis. */
const MIMIC_DEPTH = 10;
const MIMIC_MOVETIME_MS = 800;
const MIMIC_MULTI_PV = 5;

/** Stages a build reports, in order. `done` is the job's own final state. */
export type ProfileBuildStage = 'searching' | 'importing' | 'analysing';

export interface ProfileBuildHooks {
  /** Report the stage the build just entered. */
  stage?: (stage: ProfileBuildStage, message: string) => void;
  /** Report how many of the queued analyses have finished. */
  analysisProgress?: (done: number, total: number) => void;
  /** Wait (bounded) for the queued analyses before building the profile. */
  awaitAnalyses?: boolean;
}

export interface ProfileBuildResult {
  bot: PublicBot;
  /** Games this build started analysing, so the caller can say so. */
  queued: number;
  /** Games imported for this build (0 when the archive already had them). */
  imported: number;
  platform: PlatformName | null;
  gamesUsed: number;
}

interface StoredProfileRow {
  id?: string;
  key: string;
  scope: string;
  username: string;
  rating: number;
  gamesUsed: number;
  generatedAt: Date;
}

interface StoredProfile extends StoredProfileRow {
  openingTree: ProfileOpeningNode[];
  lossTable: ProfileLossTable;
}

/** The game fields a profile build reads (one bounded query). */
interface ProfileGameRow {
  id: string;
  pgn: string;
  whiteUsername: string | null;
  blackUsername: string | null;
  whiteRating: number | null;
  blackRating: number | null;
  account: { lichessToken: string | null };
  analysis: {
    status: string;
    moves: { ply: number; centipawnLoss: number }[];
  } | null;
}

/**
 * Builds, edits and plays the `profile:<username>` bots.
 *
 * A profile copies what a player measurably does: their opening choices from
 * the first 12 plies and their centipawn-loss distribution per phase. Games
 * come from the caller's own archive, or from a shared archive imported on
 * demand for a rival. A rival's profile is stored once with no owner
 * (`scope: shared`), so every user can pick it and nobody has to re-import
 * it; a profile built from the caller's own linked account belongs to them
 * and only they can rename or delete it.
 */
@Injectable()
export class PlayerProfileService {
  private readonly logger = new Logger(PlayerProfileService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly stockfish: StockfishService,
    private readonly analysis: AnalysisService,
    private readonly platforms: PlatformsService,
  ) {}

  /** Stored profiles the caller may pick: theirs first in the list. */
  async list(userId: string): Promise<PublicBot[]> {
    const rows = await this.prisma.playerProfile.findMany({
      where: { OR: [{ scope: userId }, { scope: SHARED_SCOPE }] },
      orderBy: [{ generatedAt: 'desc' }, { key: 'asc' }],
      take: 20,
    });
    return rows.map((row) => this.toPublicBot(row, row.scope === userId));
  }

  /**
   * Build (or rebuild) a profile. A username that is not one of the caller's
   * linked accounts produces a shared bot: it is imported once, then reused
   * by every user. With `awaitAnalyses` the build waits (bounded) for the
   * games it started analysing, so the error model is measured rather than
   * the phase defaults.
   */
  async build(
    userId: string,
    rawUsername: string,
    hooks: ProfileBuildHooks = {},
  ): Promise<ProfileBuildResult> {
    const username = rawUsername?.trim() ?? '';
    if (username.length < 1 || username.length > 40) {
      throw new BadRequestException('username must be 1 to 40 characters');
    }
    const key = username.toLowerCase();

    hooks.stage?.('searching', `Looking for ${username} in your archive`);

    // An account the caller owns is their own archive, even when a bot was
    // built from it. A username that is not the caller's own login is only
    // here for bots: move the row to the bot archive so its games leave the
    // library, progress, repertoire and dashboard on the next read.
    const ownAccount = await this.prisma.platformAccount.findFirst({
      where: {
        scopeKey: userId,
        username: { equals: username, mode: 'insensitive' },
      },
      select: { id: true },
    });
    if (ownAccount) {
      const owner = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { username: true },
      });
      if (owner?.username?.toLowerCase() !== key) {
        await this.prisma.platformAccount.update({
          where: { id: ownAccount.id },
          data: { purpose: 'BOT' },
        });
      }
    }
    const scope = ownAccount ? userId : SHARED_SCOPE;

    if (scope === SHARED_SCOPE) {
      // Built once, read by everyone: another user's build is not replaced.
      const shared = await this.prisma.playerProfile.findUnique({
        where: { scope_key: { scope: SHARED_SCOPE, key } },
      });
      if (shared) {
        return {
          bot: this.toPublicBot(shared, false),
          queued: 0,
          imported: 0,
          platform: null,
          gamesUsed: shared.gamesUsed,
        };
      }
    }

    let games = await this.loadGames(userId, username);
    let imported = 0;
    let platform: PlatformName | null = null;

    // A rival with no games yet is imported on demand: the bot the user asked
    // for is built from the player's newest public games, not from nothing.
    if (!ownAccount && games.length < MIN_PROFILE_GAMES) {
      hooks.stage?.(
        'importing',
        `Importing the last ${PROFILE_IMPORT_GAMES} games of ${username}`,
      );
      const result = await this.platforms.importRecentGames(
        username,
        PROFILE_IMPORT_GAMES,
      );
      imported = result.imported;
      platform = result.platform;
      games = await this.loadGames(userId, username);
    }

    if (games.length === 0) {
      throw new BadRequestException(
        `No games found for ${username} on chess.com or Lichess: check the spelling.`,
      );
    }

    // A rival's games must be public: imported-with-a-token accounts can hold
    // private games, so those are skipped entirely.
    const publicOnly = (rows: ProfileGameRow[]) =>
      ownAccount ? rows : rows.filter((game) => !game.account.lichessToken);
    const summarize = (rows: ProfileGameRow[]) =>
      buildProfile(
        rows.map((game) => {
          const playerWhite = game.whiteUsername?.toLowerCase() === key;
          const moves =
            game.analysis && game.analysis.status === 'COMPLETED'
              ? game.analysis.moves
              : [];
          return {
            pgn: game.pgn,
            playerWhite,
            rating: playerWhite ? game.whiteRating : game.blackRating,
            losses: moves
              .filter((move) => (move.ply % 2 === 0) === playerWhite)
              .map((move) => ({ ply: move.ply, cp: move.centipawnLoss })),
          };
        }),
      );

    let usable = publicOnly(games);
    let data = summarize(usable);
    if (data.gamesUsed < MIN_PROFILE_GAMES) {
      throw new BadRequestException(
        `Not enough games for ${username}: found ${data.gamesUsed}, need ${MIN_PROFILE_GAMES}. Sync more games first.`,
      );
    }

    // Start an analysis for the newest games that have no finished run, so a
    // rebuild copies a measured error rate instead of the phase defaults.
    const pending = usable
      .filter((game) => game.analysis?.status !== 'COMPLETED')
      .slice(0, RIVAL_ANALYSIS_LIMIT);
    let queued = 0;
    for (const game of pending) {
      try {
        await this.analysis.start(
          game.id,
          PROFILE_ANALYSIS_DEPTH,
          userId,
          'BOT',
        );
        queued += 1;
      } catch (err) {
        // A refused start (already running, rate limit) must not fail the
        // build: the profile is still usable from the opening tree.
        this.logger.warn(
          `Could not start analysis for ${game.id}: ${(err as Error).message}`,
        );
      }
    }

    if (hooks.awaitAnalyses && pending.length > 0) {
      hooks.stage?.(
        'analysing',
        `Analysing ${pending.length} games for the error model`,
      );
      await this.waitForAnalyses(
        pending.map((game) => game.id),
        hooks,
      );
      games = await this.loadGames(userId, username);
      usable = publicOnly(games);
      data = summarize(usable);
    }

    const display =
      usable
        .map((game) => game.whiteUsername ?? game.blackUsername)
        .find((name) => name?.toLowerCase() === key) ?? username;

    const values = {
      username: display,
      rating: data.rating,
      gamesUsed: data.gamesUsed,
      openingTree: data.openingTree as unknown as Prisma.InputJsonValue,
      lossTable: data.lossTable as unknown as Prisma.InputJsonValue,
      generatedAt: new Date(),
    };
    const row = await this.prisma.playerProfile.upsert({
      where: { scope_key: { scope, key } },
      create: {
        userId: ownAccount ? userId : null,
        scope,
        key,
        ...values,
      },
      update: values,
    });

    return {
      bot: this.toPublicBot(row, Boolean(ownAccount)),
      queued,
      imported,
      platform,
      gamesUsed: data.gamesUsed,
    };
  }

  /** Play one move as `profile:<username>` (the caller's bot, else shared). */
  async play(userId: string, fen: string, botId: string): Promise<BotMove> {
    const key = botId.slice(PROFILE_BOT_PREFIX.length).toLowerCase();
    const own = key
      ? await this.prisma.playerProfile.findUnique({
          where: { scope_key: { scope: userId, key } },
        })
      : null;
    const row =
      own ??
      (key
        ? await this.prisma.playerProfile.findUnique({
            where: { scope_key: { scope: SHARED_SCOPE, key } },
          })
        : null);
    if (!row) {
      throw new NotFoundException(`Unknown bot "${botId}"`);
    }
    const profile: StoredProfile = {
      key: row.key,
      scope: row.scope,
      username: row.username,
      rating: row.rating,
      gamesUsed: row.gamesUsed,
      openingTree: (row.openingTree ?? []) as unknown as ProfileOpeningNode[],
      lossTable: (row.lossTable ?? {
        opening: [],
        middlegame: [],
        endgame: [],
      }) as unknown as ProfileLossTable,
      generatedAt: row.generatedAt,
    };

    let chess: Chess;
    try {
      chess = new Chess(fen);
    } catch {
      throw new BadRequestException('fen must be a legal position');
    }
    if (chess.isGameOver()) {
      throw new BadRequestException(
        'The position is already over — there is no move to play',
      );
    }

    const ply = plyFromFen(chess.fen());
    if (ply < OPENING_PLIES) {
      const san = pickOpeningSan(profile.openingTree, chess.fen());
      if (san) {
        const played = this.playSan(chess, san);
        // A stored line that is illegal here (a transposition into a different
        // position) falls through to the engine instead of failing the move.
        if (played) {
          return {
            botId,
            uci: `${played.from}${played.to}${played.promotion ?? ''}`,
            san: played.san,
            fen: chess.fen(),
            rating: profile.rating,
            depth: 0,
            source: 'tree',
          };
        }
      }
    }

    const evaluation = await this.stockfish.evaluate({
      fen: chess.fen(),
      depth: MIMIC_DEPTH,
      movetime: MIMIC_MOVETIME_MS,
      multiPv: MIMIC_MULTI_PV,
      limitStrength: { elo: profile.rating },
    });

    const lines = evaluation.lines ?? [];
    const bestCp = lines[0]?.cp;
    const sampled = sampleLoss(profile.lossTable, phaseForPly(ply));
    const target = bestCp === undefined ? undefined : bestCp - sampled;
    const chosen =
      (target === undefined
        ? evaluation.bestMove
        : pickCandidate(lines, target)) ?? evaluation.bestMove;

    const played =
      (chosen ? applyUci(chess, chosen) : null) ??
      (evaluation.bestMove && evaluation.bestMove !== chosen
        ? applyUci(chess, evaluation.bestMove)
        : null);
    if (!played) {
      throw new ServiceUnavailableException(
        'The engine returned no legal move for this position',
      );
    }

    return {
      botId,
      uci: `${played.from}${played.to}${played.promotion ?? ''}`,
      san: played.san,
      fen: chess.fen(),
      rating: profile.rating,
      depth: evaluation.depth,
      source: 'engine',
    };
  }

  /** Rename a bot the caller built. A shared bot stays read-only. */
  async rename(
    userId: string,
    rawUsername: string,
    label: string,
  ): Promise<{ bot: PublicBot }> {
    const row = await this.findOwned(userId, rawUsername);
    const name = label?.trim() ?? '';
    if (name.length < 1 || name.length > 40) {
      throw new BadRequestException('label must be 1 to 40 characters');
    }
    const updated = await this.prisma.playerProfile.update({
      where: { id: row.id },
      data: { username: name },
    });
    return { bot: this.toPublicBot(updated, true) };
  }

  /** Delete a bot the caller built; the imported games are left in place. */
  async remove(userId: string, rawUsername: string) {
    const row = await this.findOwned(userId, rawUsername);
    await this.prisma.playerProfile.delete({ where: { id: row.id } });
    return { deleted: true };
  }

  /**
   * The caller's own profile row, or an explanation: a shared bot is `403`
   * (it was built for everyone) and an unknown key is `404`.
   */
  private async findOwned(
    userId: string,
    rawUsername: string,
  ): Promise<StoredProfileRow> {
    const username = rawUsername?.trim() ?? '';
    if (username.length < 1 || username.length > 40) {
      throw new BadRequestException('username must be 1 to 40 characters');
    }
    const key = username.toLowerCase();
    const own = await this.prisma.playerProfile.findUnique({
      where: { scope_key: { scope: userId, key } },
    });
    if (own) return own;
    const shared = await this.prisma.playerProfile.findUnique({
      where: { scope_key: { scope: SHARED_SCOPE, key } },
    });
    if (shared) {
      throw new ForbiddenException(
        'Only the player who built this bot can edit it.',
      );
    }
    throw new NotFoundException(`Unknown bot "${PROFILE_BOT_PREFIX}${key}"`);
  }

  /** Newest games for a username: the caller's own plus shared imports. */
  private loadGames(
    userId: string,
    username: string,
  ): Promise<ProfileGameRow[]> {
    return this.prisma.game.findMany({
      where: {
        account: { OR: [{ userId }, { userId: null }] },
        OR: [
          { whiteUsername: { equals: username, mode: 'insensitive' } },
          { blackUsername: { equals: username, mode: 'insensitive' } },
        ],
      },
      orderBy: [{ playedAt: 'desc' }, { id: 'desc' }],
      take: MAX_PROFILE_GAMES,
      select: {
        id: true,
        pgn: true,
        whiteUsername: true,
        blackUsername: true,
        whiteRating: true,
        blackRating: true,
        account: { select: { lichessToken: true } },
        analysis: {
          select: {
            status: true,
            moves: { select: { ply: true, centipawnLoss: true } },
          },
        },
      },
    });
  }

  /**
   * Bounded poll for the analyses a build started. It stops at the deadline
   * instead of holding a job open forever, and reports what finished so the
   * caller can say how far the model got.
   */
  private async waitForAnalyses(
    gameIds: string[],
    hooks: ProfileBuildHooks,
  ): Promise<void> {
    const deadline = Date.now() + PROFILE_ANALYSIS_WAIT_MS;
    for (;;) {
      const rows = await this.prisma.gameAnalysis.findMany({
        where: { gameId: { in: gameIds } },
        select: { gameId: true, status: true },
      });
      const done = rows.filter(
        (row) =>
          row.status === 'COMPLETED' ||
          row.status === 'FAILED' ||
          row.status === 'CANCELLED',
      ).length;
      hooks.analysisProgress?.(done, gameIds.length);
      if (done >= gameIds.length) return;
      if (Date.now() >= deadline) {
        this.logger.warn(
          `Bot build kept ${gameIds.length - done} analyses running past the wait`,
        );
        return;
      }
      await new Promise((resolve) =>
        setTimeout(resolve, PROFILE_ANALYSIS_POLL_MS),
      );
    }
  }

  private playSan(chess: Chess, san: string) {
    try {
      return chess.move(san);
    } catch {
      return null;
    }
  }

  /** A picker row; `editable` only for a bot the caller built. */
  private toPublicBot(
    row: {
      key: string;
      username: string;
      rating: number;
      gamesUsed: number;
      generatedAt: Date;
    },
    editable: boolean,
  ): PublicBot {
    return {
      id: `${PROFILE_BOT_PREFIX}${row.key}`,
      label: row.username,
      rating: row.rating,
      description: `Plays like ${row.username}: their opening choices and a measured error rate from ${row.gamesUsed} games. Not their exact play.`,
      editable,
      shared: !editable,
    };
  }
}
