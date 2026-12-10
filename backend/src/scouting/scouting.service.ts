import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PlatformsService } from '../platforms/platforms.service';
import {
  buildScoutingReport,
  MIN_SCOUTING_GAMES,
  SCOUTING_SAMPLE,
  type ScoutingReport,
} from './scouting';

/**
 * Scouting reuses the platform import path and the stored games: it imports a
 * public sample through `PlatformsService.importRecentGames` when the opponent
 * is not stored yet, then reads only those games. It never runs an engine, so
 * a scan answers in the time an import takes and costs nothing else.
 */
@Injectable()
export class ScoutingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly platforms: PlatformsService,
  ) {}

  async scan(userId: string, rawUsername: string): Promise<ScoutingReport> {
    const username = rawUsername?.trim() ?? '';
    if (username.length < 1 || username.length > 40) {
      throw new NotFoundException('username must be 1 to 40 characters');
    }

    const before = await this.countGames(username);
    if (before < MIN_SCOUTING_GAMES) {
      const imported = await this.platforms.importRecentGames(
        username,
        SCOUTING_SAMPLE,
      );
      if (imported.platform === null) {
        throw new NotFoundException(
          `No public player "${username}" was found on chess.com or Lichess`,
        );
      }
    }

    const rows = await this.prisma.game.findMany({
      where: {
        OR: [
          { whiteUsername: { equals: username, mode: 'insensitive' } },
          { blackUsername: { equals: username, mode: 'insensitive' } },
        ],
      },
      orderBy: [{ playedAt: 'desc' }, { id: 'desc' }],
      take: SCOUTING_SAMPLE * 2,
      select: {
        id: true,
        pgn: true,
        result: true,
        openingName: true,
        whiteUsername: true,
        blackUsername: true,
        whiteRating: true,
        blackRating: true,
        playedAt: true,
        platform: true,
      },
    });

    const report = buildScoutingReport(
      username,
      rows.map((row) => ({
        ...row,
        platform: String(row.platform),
        playedAt: row.playedAt ? row.playedAt.toISOString() : null,
      })),
      rows[0] ? String(rows[0].platform) : 'UNKNOWN',
    );

    if (report.games < MIN_SCOUTING_GAMES) {
      throw new NotFoundException(
        `Not enough games for ${username}: found ${report.games}, need ${MIN_SCOUTING_GAMES}`,
      );
    }
    return report;
  }

  private async countGames(username: string): Promise<number> {
    return this.prisma.game.count({
      where: {
        OR: [
          { whiteUsername: { equals: username, mode: 'insensitive' } },
          { blackUsername: { equals: username, mode: 'insensitive' } },
        ],
      },
    });
  }
}
