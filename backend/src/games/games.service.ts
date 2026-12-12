import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Chess } from 'chess.js';
import { PrismaService } from '../prisma/prisma.service';
import { withoutAccountSecret } from '../common/public-account';
import {
  DEFAULT_GAMES_PAGE_SIZE,
  MAX_GAMES_PAGE_SIZE,
  type GameSortKey,
  type SortDirection,
} from './dto/games.dto';
import type { GameSource, GameResult, Platform, TimeClass } from '@prisma/client';

export interface CreateGameInput {
  accountId: string;
  platform: Platform;
  externalId: string;
  pgn: string;
  source?: GameSource;
  timeControl?: string;
  timeClass?: TimeClass;
  rated?: boolean;
  whiteUsername?: string;
  blackUsername?: string;
  openingName?: string;
  playedAt?: Date;
  endReason?: string;
}

export interface GameListFilter {
  /** Optional single-account scope; ownership is always enforced by userId. */
  accountId?: string;
  take?: number;
  cursor?: string;
  platform?: Platform;
  timeClass?: TimeClass;
  result?: GameResult;
  opening?: string;
  since?: Date;
  until?: Date;
  sort?: GameSortKey;
  dir?: SortDirection;
}

interface GameCursor {
  /** `playedAt` ISO string, or null for a game without a date. */
  v: string | null;
  id: string;
  /** The sort key/direction the cursor was issued for. */
  s: GameSortKey;
  d: SortDirection;
}

@Injectable()
export class GamesService {
  constructor(private readonly prisma: PrismaService) {}

  create(input: CreateGameInput) {
    // Validate PGN via chess.js — throws on malformed input.
    const chess = new Chess();
    chess.loadPgn(input.pgn);

    return this.prisma.game.create({
      data: {
        accountId: input.accountId,
        platform: input.platform,
        externalId: input.externalId,
        source: input.source ?? 'IMPORTED',
        pgn: input.pgn,
        timeControl: input.timeControl,
        timeClass: input.timeClass,
        rated: input.rated,
        whiteUsername: input.whiteUsername,
        blackUsername: input.blackUsername,
        openingName: input.openingName,
        playedAt: input.playedAt,
        endReason: input.endReason,
      },
    });
  }

  async findOne(id: string, userId?: string) {
    const game = await this.prisma.game.findUnique({
      where: { id },
      include: { account: true, analysis: true },
    });
    if (!game) throw new NotFoundException(`Game ${id} not found`);
    if (userId && game.account.userId !== userId) {
      throw new ForbiddenException('Cross-user access is not allowed');
    }
    // The linked account is part of the payload, but its token is not.
    return { ...game, account: withoutAccountSecret(game.account) };
  }

  /**
   * Cursor-paginated game stream owned by `userId`.
   *
   * The default page is 20 rows and the maximum is 100; a caller that needs a
   * larger window must ask for one and is still bounded. Results are ordered
   * by `(playedAt, id)` with missing dates last, so a keyset cursor advances
   * without duplicates even when several games share a timestamp.
   */
  async list(userId: string, filter: GameListFilter = {}) {
    const take = this.pageSize(filter.take);
    const sort: GameSortKey = filter.sort ?? 'playedAt';
    const dir: SortDirection = filter.dir ?? 'desc';

    const conditions: Record<string, unknown>[] = [
      // A bot archive is not the player's archive: its games never reach the
      // library, even when a legacy build attached the row to the user.
      { account: { userId, purpose: 'SYNCED' } },
    ];
    if (filter.accountId) conditions.push({ accountId: filter.accountId });
    if (filter.platform) conditions.push({ platform: filter.platform });
    if (filter.timeClass) conditions.push({ timeClass: filter.timeClass });
    if (filter.result) conditions.push({ result: filter.result });
    if (filter.opening) {
      conditions.push({
        openingName: { contains: filter.opening, mode: 'insensitive' },
      });
    }
    if (filter.since || filter.until) {
      conditions.push({
        playedAt: {
          ...(filter.since ? { gte: filter.since } : {}),
          ...(filter.until ? { lte: filter.until } : {}),
        },
      });
    }

    const cursor = this.decodeCursor(filter.cursor, sort, dir);
    if (cursor) conditions.push(this.cursorWhere(cursor));

    const rows = await this.prisma.game.findMany({
      where: { AND: conditions },
      orderBy: [
        { playedAt: { sort: dir, nulls: 'last' } },
        { id: dir },
      ],
      take: take + 1,
      // The library shows each game's analysis state and, for a completed
      // run, its evaluation shape: the move rows ride along (ply, evalAfter,
      // classification only) so the row can carry a graph without a second
      // request per game. A page is bounded (20 by default, 100 max), so the
      // series stay bounded with it.
      include: {
        analysis: {
          select: {
            status: true,
            accuracyWhite: true,
            accuracyBlack: true,
            moves: {
              select: { ply: true, evalAfter: true, classification: true },
              orderBy: { ply: 'asc' },
            },
          },
        },
      },
    });

    const hasMore = rows.length > take;
    const page = hasMore ? rows.slice(0, take) : rows;
    const data = page.map((game) => {
      // Only a completed run has a readable series. A re-run in flight has
      // its old move rows cleared server-side, and mapping them anyway would
      // draw a finished graph under a "running" badge.
      const completed = game.analysis?.status === 'COMPLETED';
      const moves = completed ? (game.analysis?.moves ?? []) : [];
      // The joined analysis already became the flat fields below; keeping it
      // (and its move rows a second time, as series) would double the payload.
      const { analysis: _joined, ...rest } = game;
      return {
        ...rest,
        hasAnalysis: completed,
        analysisStatus: game.analysis?.status ?? null,
        accuracyWhite: game.analysis?.accuracyWhite ?? null,
        accuracyBlack: game.analysis?.accuracyBlack ?? null,
        // White-centric pawns after each ply, with the classification that
        // produced each step. Aligned by index; null unless COMPLETED.
        evalSeries: completed ? moves.map((m) => m.evalAfter) : null,
        evalClassifications: completed
          ? moves.map((m) => m.classification)
          : null,
      };
    });
    const last = data[data.length - 1];
    return {
      data,
      nextCursor:
        hasMore && last
          ? this.encodeCursor({
              v: last.playedAt ? last.playedAt.toISOString() : null,
              id: last.id,
              s: sort,
              d: dir,
            })
          : null,
    };
  }

  async remove(id: string, userId?: string) {
    await this.findOne(id, userId);
    await this.prisma.game.delete({ where: { id } });
    return { deleted: true };
  }

  /** Throw unless the account belongs to the given user. */
  async assertAccountOwner(accountId: string, userId: string) {
    const account = await this.prisma.platformAccount.findUnique({
      where: { id: accountId },
      select: { userId: true },
    });
    if (!account) throw new NotFoundException(`Account ${accountId} not found`);
    if (account.userId !== userId) {
      throw new ForbiddenException('Cross-user access is not allowed');
    }
  }

  /** SAN move list from a stored game's PGN. */
  sanMoves(game: { pgn: string }): string[] {
    const chess = new Chess();
    chess.loadPgn(game.pgn);
    return chess.history();
  }

  private pageSize(requested?: number): number {
    if (requested === undefined) return DEFAULT_GAMES_PAGE_SIZE;
    return Math.min(Math.max(Math.trunc(requested), 1), MAX_GAMES_PAGE_SIZE);
  }

  private encodeCursor(cursor: GameCursor): string {
    return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
  }

  private decodeCursor(
    raw: string | undefined,
    sort: GameSortKey,
    dir: SortDirection,
  ): GameCursor | null {
    if (!raw) return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    } catch {
      throw new BadRequestException('cursor is not a valid page token');
    }
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      throw new BadRequestException('cursor is not a valid page token');
    }
    const token = parsed as Record<string, unknown>;
    const id = token.id;
    const v = token.v;
    const validDate =
      v === null ||
      (typeof v === 'string' && !Number.isNaN(new Date(v).getTime()));
    if (
      typeof id !== 'string' ||
      id.length === 0 ||
      !validDate ||
      token.s !== sort ||
      token.d !== dir
    ) {
      throw new BadRequestException(
        'cursor does not match this sort; request a fresh first page',
      );
    }
    return { v: v as string | null, id, s: sort, d: dir };
  }

  /**
   * Keyset predicate for the next page. Dates are ordered with NULLs last, so
   * a page after a dated row still has to include the undated rows (in both
   * directions: they sort after every dated row). Once the cursor is itself
   * undated, only the remaining undated rows follow.
   */
  private cursorWhere(cursor: GameCursor): Record<string, unknown> {
    const idComparison = cursor.d === 'desc' ? 'lt' : 'gt';
    if (cursor.v === null) {
      return { playedAt: null, id: { [idComparison]: cursor.id } };
    }
    const playedAt = new Date(cursor.v);
    if (cursor.d === 'desc') {
      return {
        OR: [
          { playedAt: { lt: playedAt } },
          { playedAt, id: { [idComparison]: cursor.id } },
          { playedAt: null },
        ],
      };
    }
    return {
      OR: [
        { playedAt: { gt: playedAt } },
        { playedAt, id: { [idComparison]: cursor.id } },
        { playedAt: null },
      ],
    };
  }
}
