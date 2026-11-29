import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Chess } from 'chess.js';
import { PrismaService } from '../prisma/prisma.service';
import { withoutAccountSecret } from '../common/public-account';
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
  take?: number;
  cursor?: string;
  timeClass?: TimeClass;
  result?: GameResult;
  opening?: string;
  since?: Date;
  until?: Date;
  skip?: number;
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
   * Cursor-paginated, filterable game list. Returns `{ data, nextCursor }`;
   * `nextCursor` is null when the window is exhausted.
   */
  async list(accountId: string, filter: GameListFilter = {}) {
    const take = Math.min(Math.max(filter.take ?? 50, 1), 200);
    const where: Record<string, unknown> = { accountId };
    if (filter.timeClass) where.timeClass = filter.timeClass;
    if (filter.result) where.result = filter.result;
    if (filter.opening) where.openingName = { contains: filter.opening, mode: 'insensitive' };
    if (filter.since || filter.until) {
      where.playedAt = {
        ...(filter.since ? { gte: filter.since } : {}),
        ...(filter.until ? { lte: filter.until } : {}),
      };
    }

    const cursor = this.parseCursor(filter.cursor);
    if (cursor) {
      // Keyset on (playedAt desc, id desc); ANDed with the filters above.
      Object.assign(where, {
        OR: [
          { playedAt: { lt: cursor.playedAt } },
          { playedAt: cursor.playedAt, id: { lt: cursor.id } },
        ],
      });
    }

    const rows = await this.prisma.game.findMany({
      where,
      orderBy: [{ playedAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      // The library shows each game's analysis state; COMPLETED is what makes
      // a game's stored review readable, so the row carries that status.
      include: {
        analysis: {
          select: {
            status: true,
            accuracyWhite: true,
            accuracyBlack: true,
          },
        },
      },
      ...(filter.skip && !cursor ? { skip: filter.skip } : {}),
    });

    const hasMore = rows.length > take;
    const page = hasMore ? rows.slice(0, take) : rows;
    const data = page.map((game) => ({
      ...game,
      hasAnalysis: game.analysis?.status === 'COMPLETED',
      analysisStatus: game.analysis?.status ?? null,
      accuracyWhite: game.analysis?.accuracyWhite ?? null,
      accuracyBlack: game.analysis?.accuracyBlack ?? null,
    }));
    const last = data[data.length - 1];
    return {
      data,
      nextCursor:
        hasMore && last
          ? `${(last.playedAt ?? last.createdAt).toISOString()}_${last.id}`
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

  private parseCursor(cursor?: string): { playedAt: Date; id: string } | null {
    if (!cursor) return null;
    const sep = cursor.lastIndexOf('_');
    if (sep < 0) return null;
    const playedAt = new Date(cursor.slice(0, sep));
    const id = cursor.slice(sep + 1);
    if (Number.isNaN(playedAt.getTime()) || !id) return null;
    return { playedAt, id };
  }
}
