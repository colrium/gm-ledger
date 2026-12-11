import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { Chess } from 'chess.js';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { appConfig } from '../config/app.config';
import {
  accuracyPercent,
  BLINDFOLD_PIECES_BY_LEVEL,
  BLINDFOLD_SHOW_MS_BY_LEVEL,
  decideLevel,
  issueBlindfoldToken,
  nonKingCount,
  pickBlindfoldCandidate,
  placementsError,
  scoreBlindfold,
  trimBookPosition,
  verifyBlindfoldToken,
  VISION_DRILLS,
  visionResultError,
  type BlindfoldPlacement,
  type VisionDrillName,
  type VisionLevelState,
  type VisionModeName,
} from './vision';

const HISTORY_DEFAULT_TAKE = 20;
const HISTORY_MAX_TAKE = 100;
const STATS_ROW_CAP = 2000;
const BLINDFOLD_SCAN_GAMES = 40;
const BLINDFOLD_MIN_PLY = 20;

export interface StoredVisionResult {
  id: string;
  userId: string;
  drill: VisionDrillName;
  level: number;
  mode: VisionModeName;
  attempts: number;
  correct: number;
  score: number;
  durationMs: number;
  details: unknown;
  createdAt: Date;
  accuracy: number | null;
}

export interface VisionDrillStats {
  drill: VisionDrillName;
  bestScore: number | null;
  runs: number;
  /** Last ten runs, oldest first, for sparkline and trend rendering. */
  lastTen: StoredVisionResult[];
  accuracyTrend: (number | null)[];
  levelState: VisionLevelState;
}

export interface BlindfoldNext {
  token: string;
  fen: string;
  showMs: number;
  source: string;
  level: number;
  pieceCount: number;
}

function toStored(row: {
  id: string;
  userId: string;
  drill: string;
  level: number;
  mode: string;
  attempts: number;
  correct: number;
  score: number;
  durationMs: number;
  details: Prisma.JsonValue | null;
  createdAt: Date;
}): StoredVisionResult {
  return {
    id: row.id,
    userId: row.userId,
    drill: row.drill as VisionDrillName,
    level: row.level,
    mode: row.mode as VisionModeName,
    attempts: row.attempts,
    correct: row.correct,
    score: row.score,
    durationMs: row.durationMs,
    details: row.details,
    createdAt: row.createdAt,
    accuracy: accuracyPercent(row.correct, row.attempts),
  };
}

@Injectable()
export class VisionService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(appConfig.KEY)
    private readonly config: ConfigType<typeof appConfig>,
  ) {}

  /** Validate, store, then decide the level from the full stored history. */
  async storeResult(userId: string, input: {
    drill: VisionDrillName;
    level: number;
    mode: VisionModeName;
    attempts: number;
    correct: number;
    score?: number;
    durationMs: number;
    details?: Record<string, unknown>;
  }): Promise<{ result: StoredVisionResult; levelState: VisionLevelState }> {
    const error = visionResultError(input);
    if (error) throw new BadRequestException(error);
    const row = await this.prisma.visionResult.create({
      data: {
        userId,
        drill: input.drill,
        level: input.level,
        mode: input.mode,
        attempts: input.attempts,
        correct: input.correct,
        score: input.score ?? input.correct,
        durationMs: input.durationMs,
        details: (input.details ?? undefined) as Prisma.InputJsonValue | undefined,
      },
    });
    const levelState = await this.levelStateFor(userId, input.drill);
    return { result: toStored(row), levelState };
  }

  /** Per drill best, last ten, trend and the server decided level. */
  async stats(userId: string): Promise<{ drills: VisionDrillStats[] }> {
    const rows = await this.prisma.visionResult.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: STATS_ROW_CAP,
    });
    const drills = VISION_DRILLS.map((drill) => {
      const scoped = rows
        .filter((row) => row.drill === drill)
        .map(toStored);
      const lastTen = scoped.slice(-10);
      return {
        drill,
        bestScore:
          scoped.length > 0 ? Math.max(...scoped.map((row) => row.score)) : null,
        runs: scoped.length,
        lastTen,
        accuracyTrend: lastTen.map((row) => row.accuracy),
        levelState: decideLevel(drill, scoped),
      } satisfies VisionDrillStats;
    });
    return { drills };
  }

  /** Newest first history with a keyset cursor on `(createdAt, id)`. */
  async history(
    userId: string,
    filter: { take?: number; cursor?: string; drill?: VisionDrillName },
  ): Promise<{ data: StoredVisionResult[]; nextCursor: string | null }> {
    const take = Math.min(
      Math.max(Math.trunc(filter.take ?? HISTORY_DEFAULT_TAKE), 1),
      HISTORY_MAX_TAKE,
    );
    const conditions: Prisma.VisionResultWhereInput[] = [{ userId }];
    if (filter.drill) conditions.push({ drill: filter.drill });
    if (filter.cursor) {
      const cursor = this.decodeCursor(filter.cursor);
      conditions.push({
        OR: [
          { createdAt: { lt: cursor.v } },
          { createdAt: cursor.v, id: { lt: cursor.id } },
        ],
      });
    }
    const where: Prisma.VisionResultWhereInput = { AND: conditions };
    const rows = await this.prisma.visionResult.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
    });
    const hasMore = rows.length > take;
    const page = (hasMore ? rows.slice(0, take) : rows).map(toStored);
    const last = page[page.length - 1];
    return {
      data: page,
      nextCursor:
        hasMore && last
          ? Buffer.from(
              JSON.stringify({ v: last.createdAt.toISOString(), id: last.id }),
              'utf8',
            ).toString('base64url')
          : null,
    };
  }

  /**
   * Next blindfold position. Middlegame or endgame positions come from the
   * player's own analysed games; the closest piece count to the level wins.
   * With no analysed candidate a book opening position is trimmed to the
   * level count and the source says `book` plainly.
   */
  async blindfoldNext(
    userId: string,
    levelInput?: number,
    now = Date.now(),
  ): Promise<BlindfoldNext> {
    const level =
      levelInput ??
      (await this.levelStateFor(userId, 'BLINDFOLD')).recommendedLevel;
    if (!Number.isInteger(level) || level < 1 || level > 5) {
      throw new BadRequestException('level must be an integer from 1 to 5');
    }
    const target = BLINDFOLD_PIECES_BY_LEVEL[level];
    const priorRuns = await this.prisma.visionResult.count({
      where: { userId, drill: 'BLINDFOLD' },
    });

    const candidates = await this.gameCandidates(userId);
    const picked = pickBlindfoldCandidate(candidates, target, priorRuns);
    if (picked) {
      return this.blindfoldResponse(userId, level, picked.fen, picked.source, now);
    }

    const book = await this.bookCandidate(target, priorRuns);
    if (book) {
      return this.blindfoldResponse(userId, level, book.fen, 'book', now);
    }
    throw new NotFoundException(
      'No analysed game position is stored yet, and no book position could be prepared',
    );
  }

  /** Verify the token, score the rebuild, store the run, decide the level. */
  async blindfoldAttempt(
    userId: string,
    input: {
      token: string;
      placements: BlindfoldPlacement[];
      mode?: VisionModeName;
      durationMs?: number;
    },
    now = Date.now(),
  ): Promise<{
    result: StoredVisionResult;
    levelState: VisionLevelState;
    diff: ReturnType<typeof scoreBlindfold>;
  }> {
    const payload = verifyBlindfoldToken(this.config.authSecret, input.token, now);
    if (!payload) {
      throw new BadRequestException('Blindfold token is invalid or expired');
    }
    if (payload.userId !== userId) {
      throw new BadRequestException('Blindfold token is invalid or expired');
    }
    const placementError = placementsError(input.placements);
    if (placementError) throw new BadRequestException(placementError);
    const durationMs = input.durationMs ?? 0;
    if (!Number.isInteger(durationMs) || durationMs < 0 || durationMs > 900_000) {
      throw new BadRequestException('durationMs is outside the blindfold limit');
    }
    const diff = scoreBlindfold(payload.fen, input.placements);
    const row = await this.prisma.visionResult.create({
      data: {
        userId,
        drill: 'BLINDFOLD',
        level: payload.level,
        mode: input.mode ?? 'UNTIMED',
        attempts: diff.total,
        correct: diff.correct.length,
        score: diff.correct.length,
        durationMs,
        details: {
          correct: diff.correct,
          missing: diff.missing,
          extra: diff.extra,
        } as unknown as Prisma.InputJsonValue,
      },
    });
    const levelState = await this.levelStateFor(userId, 'BLINDFOLD');
    return { result: toStored(row), levelState, diff };
  }

  private blindfoldResponse(
    userId: string,
    level: number,
    fen: string,
    source: string,
    now: number,
  ): BlindfoldNext {
    return {
      token: issueBlindfoldToken(
        this.config.authSecret,
        { fen, level, userId },
        now,
      ),
      fen,
      showMs: BLINDFOLD_SHOW_MS_BY_LEVEL[level],
      source,
      level,
      pieceCount: nonKingCount(fen),
    };
  }

  private async levelStateFor(
    userId: string,
    drill: VisionDrillName,
  ): Promise<VisionLevelState> {
    const rows = await this.prisma.visionResult.findMany({
      where: { userId, drill },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: STATS_ROW_CAP,
      select: { level: true, attempts: true, correct: true },
    });
    return decideLevel(drill, rows);
  }

  private decodeCursor(raw: string): { v: Date; id: string } {
    let parsed: unknown;
    try {
      parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    } catch {
      throw new BadRequestException('cursor is not a valid page token');
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new BadRequestException('cursor is not a valid page token');
    }
    const token = parsed as Record<string, unknown>;
    const when = typeof token.v === 'string' ? new Date(token.v) : null;
    if (!when || Number.isNaN(when.getTime()) || typeof token.id !== 'string' || !token.id) {
      throw new BadRequestException('cursor is not a valid page token');
    }
    return { v: when, id: token.id };
  }

  /** Middlegame and endgame moves from the player's own analysed games. */
  private async gameCandidates(userId: string) {
    const games = await this.prisma.game.findMany({
      where: {
        account: { userId, purpose: 'SYNCED' },
        analysis: { is: { status: 'COMPLETED' } },
      },
      orderBy: [{ playedAt: 'desc' }, { id: 'desc' }],
      take: BLINDFOLD_SCAN_GAMES,
      select: {
        id: true,
        openingName: true,
        whiteUsername: true,
        blackUsername: true,
        analysis: {
          select: {
            moves: {
              where: { ply: { gte: BLINDFOLD_MIN_PLY } },
              orderBy: { ply: 'asc' },
              select: { fenBefore: true },
            },
          },
        },
      },
    });
    const candidates: { fen: string; source: string }[] = [];
    for (const game of games) {
      if (!game.analysis) continue;
      const label =
        game.openingName ??
        `${game.whiteUsername ?? 'White'} vs ${game.blackUsername ?? 'Black'}`;
      for (const move of game.analysis.moves) {
        try {
          if (new Chess(move.fenBefore).isGameOver()) continue;
        } catch {
          continue;
        }
        candidates.push({ fen: move.fenBefore, source: `Your game: ${label}` });
        if (candidates.length >= 400) break;
      }
      if (candidates.length >= 400) break;
    }
    return candidates;
  }

  /** Book fallback: opening rows trimmed to the level count, source `book`. */
  private async bookCandidate(targetNonKing: number, offset: number) {
    const rows = await this.prisma.opening.findMany({
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: 200,
      select: { fenAfter: true },
    });
    for (const row of rows) {
      if (!row.fenAfter) continue;
      const fen = trimBookPosition(row.fenAfter, targetNonKing, offset);
      if (fen) return { fen };
    }
    return null;
  }
}
