import { Injectable, NotFoundException } from '@nestjs/common';
import { Chess } from 'chess.js';
import { PrismaService } from '../prisma/prisma.service';
import type { GameSource, Platform, TimeClass } from '@prisma/client';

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

  async findOne(id: string) {
    const game = await this.prisma.game.findUnique({
      where: { id },
      include: { account: true, analysis: true },
    });
    if (!game) throw new NotFoundException(`Game ${id} not found`);
    return game;
  }

  list(accountId: string, take = 50, skip = 0) {
    return this.prisma.game.findMany({
      where: { accountId },
      orderBy: { playedAt: 'desc' },
      take,
      skip,
    });
  }

  async remove(id: string) {
    await this.findOne(id);
    await this.prisma.game.delete({ where: { id } });
    return { deleted: true };
  }

  /** SAN move list from a stored game's PGN. */
  sanMoves(game: { pgn: string }): string[] {
    const chess = new Chess();
    chess.loadPgn(game.pgn);
    return chess.history();
  }
}
