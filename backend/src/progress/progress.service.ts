import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { ProgressSnapshot } from '@prisma/client';

@Injectable()
export class ProgressService {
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
}
