import {
  BadRequestException,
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
import type { BotMove, PublicBot } from './bots.service';
import {
  MAX_PROFILE_GAMES,
  MIN_PROFILE_GAMES,
  OPENING_PLIES,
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

interface StoredProfile {
  key: string;
  username: string;
  rating: number;
  gamesUsed: number;
  openingTree: ProfileOpeningNode[];
  lossTable: ProfileLossTable;
  generatedAt: Date;
}

/**
 * Builds and plays the `profile:<username>` bots.
 *
 * Profiles are per user and computed from games already in that user's
 * archive: their own linked account, or a rival whose public games they have
 * synced. Nothing is crawled, and no platform token is used for a rival.
 */
@Injectable()
export class PlayerProfileService {
  private readonly logger = new Logger(PlayerProfileService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly stockfish: StockfishService,
    private readonly analysis: AnalysisService,
  ) {}

  /** Stored profiles as picker rows (static bots are added by the controller). */
  async list(userId: string): Promise<PublicBot[]> {
    const rows = await this.prisma.playerProfile.findMany({
      where: { userId },
      orderBy: { generatedAt: 'desc' },
      take: 20,
    });
    return rows.map((row) => this.toPublicBot(row));
  }

  /**
   * Build (or rebuild) a profile from the archive. A rival's unanalysed games
   * are queued through the normal analysis queue first, so the opening tree is
   * available immediately and the loss table fills in on a later rebuild.
   */
  async build(
    userId: string,
    rawUsername: string,
  ): Promise<{ bot: PublicBot; queued: number }> {
    const username = rawUsername?.trim() ?? '';
    if (username.length < 1 || username.length > 40) {
      throw new BadRequestException(
        'username must be 1 to 40 characters',
      );
    }
    const key = username.toLowerCase();

    const games = await this.prisma.game.findMany({
      where: {
        account: { userId },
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

    const ownAccount = await this.prisma.platformAccount.findFirst({
      where: { userId, username: { equals: username, mode: 'insensitive' } },
      select: { id: true },
    });
    // A rival's games must be public: imported-with-a-token accounts can hold
    // private games, so those are skipped entirely.
    const usable = ownAccount
      ? games
      : games.filter((game) => !game.account.lichessToken);

    if (usable.length < MIN_PROFILE_GAMES) {
      throw new BadRequestException(
        `Not enough games for ${username}: found ${usable.length}, need ${MIN_PROFILE_GAMES}. Sync more games first.`,
      );
    }

    const sources = usable.map((game) => {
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
    });

    const data = buildProfile(sources);
    if (data.gamesUsed < MIN_PROFILE_GAMES) {
      throw new BadRequestException(
        `Not enough readable games for ${username}: ${data.gamesUsed} of ${MIN_PROFILE_GAMES} needed.`,
      );
    }

    let queued = 0;
    if (!ownAccount) {
      const pending = usable
        .filter((game) => !game.analysis)
        .slice(0, RIVAL_ANALYSIS_LIMIT);
      for (const game of pending) {
        try {
          await this.analysis.enqueue(game.id, undefined, userId);
          queued += 1;
        } catch (err) {
          // A refused queue entry (already running, rate limit) must not fail
          // the build: the profile is still usable from the opening tree.
          this.logger.warn(
            `Could not queue rival analysis for ${key}: ${(err as Error).message}`,
          );
        }
      }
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
      where: { userId_key: { userId, key } },
      create: { userId, key, ...values },
      update: values,
    });

    return { bot: this.toPublicBot(row), queued };
  }

  /** Play one move as `profile:<username>`. */
  async play(userId: string, fen: string, botId: string): Promise<BotMove> {
    const key = botId.slice(PROFILE_BOT_PREFIX.length).toLowerCase();
    const row = key
      ? await this.prisma.playerProfile.findUnique({
          where: { userId_key: { userId, key } },
        })
      : null;
    if (!row) {
      throw new NotFoundException(`Unknown bot "${botId}"`);
    }
    const profile: StoredProfile = {
      key: row.key,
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

  private playSan(chess: Chess, san: string) {
    try {
      return chess.move(san);
    } catch {
      return null;
    }
  }

  private toPublicBot(row: {
    key: string;
    username: string;
    rating: number;
    gamesUsed: number;
    generatedAt: Date;
  }): PublicBot {
    return {
      id: `${PROFILE_BOT_PREFIX}${row.key}`,
      label: row.username,
      rating: row.rating,
      description: `Plays like ${row.username}: their opening choices and a measured error rate from ${row.gamesUsed} games. Not their exact play.`,
    };
  }
}
