import { Injectable, Logger } from '@nestjs/common';
import { Chess } from 'chess.js';
import { PrismaService } from '../prisma/prisma.service';
import { OpeningsService } from '../openings/openings.service';
import { ChessComAdapter } from './chesscom.adapter';
import { LichessAdapter } from './lichess.adapter';
import type { NormalizedGame, PlatformName } from './platforms.types';

@Injectable()
export class PlatformsService {
  private readonly logger = new Logger(PlatformsService.name);
  private readonly adapters: Record<PlatformName, ChessComAdapter | LichessAdapter> =
    {
      CHESS_COM: new ChessComAdapter(),
      LICHESS: new LichessAdapter(),
    };

  constructor(
    private readonly prisma: PrismaService,
    private readonly openings: OpeningsService,
  ) {}

  /** Ensure a PlatformAccount row exists for (userId, platform, username). */
  async linkAccount(userId: string, platform: PlatformName, username: string) {
    return this.prisma.platformAccount.upsert({
      where: { platform_username: { platform, username } },
      create: { userId, platform, username },
      update: {},
    });
  }

  /** Fetch games from a platform and upsert them into the DB. */
  async syncGames(
    platform: PlatformName,
    username: string,
    userId: string,
    max = 50,
  ): Promise<{ imported: number; skipped: number }> {
    const account = await this.linkAccount(userId, platform, username);
    const adapter = this.adapters[platform];
    let games: NormalizedGame[];

    if (adapter instanceof LichessAdapter) {
      games = await adapter.fetchGames(username, max);
    } else {
      games = await (adapter as ChessComAdapter).fetchGames(username);
    }

    let imported = 0;
    let skipped = 0;

    for (const game of games) {
      if (!game.pgn) {
        skipped++;
        continue;
      }
      // Fill in opening names the adapter didn't provide (chess.com
      // archives carry no opening field) via SAN-prefix detection.
      if (!game.openingName) {
        game.openingName = this.detectOpening(game.pgn)?.name;
      }
      try {
        await this.prisma.game.upsert({
          where: {
            platform_externalId: {
              platform: game.platform,
              externalId: game.externalId,
            },
          },
          create: {
            accountId: account.id,
            platform: game.platform,
            externalId: game.externalId,
            pgn: game.pgn,
            timeControl: game.timeControl,
            timeClass: game.timeClass,
            rated: game.rated,
            whiteUsername: game.whiteUsername,
            blackUsername: game.blackUsername,
            openingName: game.openingName,
            playedAt: game.playedAt,
            endReason: game.endReason,
          },
          update: {},
        });
        imported++;
      } catch (err) {
        this.logger.warn(
          `Failed to import game ${game.externalId}: ${(err as Error).message}`,
        );
        skipped++;
      }
    }

    return { imported, skipped };
  }

  /** Detect an opening name from a game's PGN (chess.js-parsed). */
  detectOpening(pgn: string) {
    try {
      const chess = new Chess();
      chess.loadPgn(pgn);
      return this.openings.detect(chess.history());
    } catch {
      return null;
    }
  }

  /**
   * Backfill `openingName` for games imported before opening detection.
   * Returns the number of games updated.
   */
  async backfillOpenings(accountId?: string): Promise<{ updated: number }> {
    const games = await this.prisma.game.findMany({
      where: { ...(accountId ? { accountId } : {}), openingName: null },
      select: { id: true, pgn: true },
    });
    let updated = 0;
    for (const game of games) {
      const match = this.detectOpening(game.pgn);
      if (!match) continue;
      await this.prisma.game.update({
        where: { id: game.id },
        data: { openingName: match.name },
      });
      updated++;
    }
    return { updated };
  }
}
