import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import type { ProgressSnapshot } from '@prisma/client';

@Injectable()
export class ProgressService {
  private readonly logger = new Logger(ProgressService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Daily snapshot upsert for a user (rating, accuracy, win rate). */
  async upsertSnapshot(input: {
    userId: string;
    date: Date;
    rating?: number;
    averageAccuracy?: number;
    blunderRate?: number;
    winRate?: number;
    gamesPlayed?: number;
  }) {
    return this.prisma.progressSnapshot.upsert({
      where: {
        userId_date: { userId: input.userId, date: input.date },
      },
      create: input,
      update: {
        rating: input.rating,
        averageAccuracy: input.averageAccuracy,
        blunderRate: input.blunderRate,
        winRate: input.winRate,
        gamesPlayed: input.gamesPlayed,
      },
    });
  }

  /** Snapshot timeline for charts. */
  timeline(userId: string, take = 90) {
    return this.prisma.progressSnapshot.findMany({
      where: { userId },
      orderBy: { date: 'asc' },
      take,
    });
  }

  /** Basic aggregate over a window (used by coaching suggestions). */
  async summary(userId: string, since: Date) {
    const snapshots = await this.prisma.progressSnapshot.findMany({
      where: { userId, date: { gte: since } },
      orderBy: { date: 'asc' },
    });

    if (snapshots.length === 0) {
      return { gamesPlayed: 0, averageAccuracy: null, winRate: null };
    }

    const gamesPlayed = snapshots.reduce<number>(
      (sum, s) => sum + (s.gamesPlayed ?? 0),
      0,
    );
    const withAccuracy = snapshots.filter(
      (s): s is ProgressSnapshot & { averageAccuracy: number } =>
        s.averageAccuracy !== null,
    );
    const withWinRate = snapshots.filter(
      (s): s is ProgressSnapshot & { winRate: number } => s.winRate !== null,
    );

    return {
      gamesPlayed,
      averageAccuracy: withAccuracy.length
        ? withAccuracy.reduce((sum, s) => sum + (s.averageAccuracy ?? 0), 0) /
          withAccuracy.length
        : null,
      winRate: withWinRate.length
        ? withWinRate.reduce((sum, s) => sum + (s.winRate ?? 0), 0) /
          withWinRate.length
        : null,
    };
  }

  /**
   * Aggregate a user's games + analyses into today's `ProgressSnapshot`.
   * Run nightly via cron, or on demand (`POST /api/progress/snapshot`) —
   * e.g. right after a platform sync.
   */
  async recordSnapshotForUser(userId: string) {
    const accounts = await this.prisma.platformAccount.findMany({
      where: { userId },
      select: { username: true },
    });
    const usernames = new Set(accounts.map((a) => a.username.toLowerCase()));

    const games = await this.prisma.game.findMany({
      where: { account: { userId } },
      include: { analysis: true },
    });

    const gamesPlayed = games.length;
    const wins = games.filter((g) => g.result === 'WIN').length;
    const decisive = games.filter(
      (g) => g.result === 'WIN' || g.result === 'LOSS',
    ).length;

    const accuracies: number[] = [];
    let blunders = 0;
    let analyzedMoves = 0;
    for (const game of games) {
      const analysis = game.analysis;
      if (!analysis) continue;
      const color = this.userColor(game, usernames);
      const acc =
        color === 'b' ? analysis.accuracyBlack : analysis.accuracyWhite;
      if (acc !== null && acc !== undefined) accuracies.push(acc);
      blunders += analysis.blunderCount;
      analyzedMoves +=
        analysis.blunderCount + analysis.mistakeCount + analysis.inaccuracyCount;
    }

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    return this.upsertSnapshot({
      userId,
      date: today,
      averageAccuracy: accuracies.length
        ? accuracies.reduce((a, b) => a + b, 0) / accuracies.length
        : undefined,
      blunderRate: analyzedMoves ? (blunders / gamesPlayed || 0) * 100 : undefined,
      winRate: decisive ? (wins / decisive) * 100 : undefined,
      gamesPlayed,
    });
  }

  /** Nightly rollup for every user with linked accounts. */
  @Cron(CronExpression.EVERY_DAY_AT_2AM)
  async nightlySnapshots() {
    const users = await this.prisma.user.findMany({
      where: { accounts: { some: {} } },
      select: { id: true },
    });
    for (const user of users) {
      try {
        await this.recordSnapshotForUser(user.id);
      } catch (err) {
        this.logger.warn(
          `Snapshot failed for user ${user.id}: ${(err as Error).message}`,
        );
      }
    }
    this.logger.log(`Nightly snapshots recorded for ${users.length} user(s).`);
  }

  private userColor(
    game: { whiteUsername?: string | null; blackUsername?: string | null },
    usernames: Set<string>,
  ): 'w' | 'b' | null {
    const lowered = new Set([...usernames].map((u) => u.toLowerCase()));
    if (game.whiteUsername && lowered.has(game.whiteUsername.toLowerCase()))
      return 'w';
    if (game.blackUsername && lowered.has(game.blackUsername.toLowerCase()))
      return 'b';
    return null;
  }
}
