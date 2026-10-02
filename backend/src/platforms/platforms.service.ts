import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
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

  constructor(private readonly prisma: PrismaService) {}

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
}
