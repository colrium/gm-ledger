import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  buildHeatmap,
  destinationSquare,
  type HeatmapReport,
} from './heatmap';
import { ratingForecast, type RatingForecast } from './forecast';
import { buildWeeklyReport, type WeeklyReport } from './weekly';
import { localDayKey } from './dashboard';
import { toUsernameSet } from './user-color';

/** Games read for the heatmap; older errors are already covered by patterns. */
const HEAT_GAME_LIMIT = 60;
/** Window of the activity heatmap. */
const ACTIVITY_DAYS = 140;
const WEEK_DAYS = 7;

const emptyDay = (date: string): ActivityDay => ({
  date,
  games: 0,
  analyses: 0,
  puzzles: 0,
  reviews: 0,
  book: 0,
  endgames: 0,
  vision: 0,
  total: 0,
});

export interface ActivityDay {
  /** The player's local calendar day, `2026-12-10`. */
  date: string;
  games: number;
  analyses: number;
  puzzles: number;
  reviews: number;
  book: number;
  endgames: number;
  /** Vision runs with at least 10 attempts on that day (backend M45). */
  vision: number;
  /** Sum of every measured action on that day. */
  total: number;
}

export interface ActivityReport {
  days: ActivityDay[];
  /** Consecutive days with at least one action, ending today (or yesterday). */
  streak: number;
  longest: number;
  total: number;
}

/**
 * Read-only insights built from stored rows: the blunder heatmap, the activity
 * calendar, the rating forecast and the weekly report. No writes, no engine
 * calls, so every answer is reproducible from the database.
 */
@Injectable()
export class InsightsService {
  constructor(private readonly prisma: PrismaService) {}

  /** The player's own errors per destination square over recent analyses. */
  async heatmap(userId: string, take = HEAT_GAME_LIMIT): Promise<HeatmapReport> {
    const [accounts, games] = await Promise.all([
      this.prisma.platformAccount.findMany({
        where: { userId, purpose: 'SYNCED' },
        select: { username: true },
      }),
      this.prisma.game.findMany({
        where: {
          account: { userId, purpose: 'SYNCED' },
          analysis: { is: { status: 'COMPLETED' } },
        },
        orderBy: [{ playedAt: 'desc' }, { id: 'desc' }],
        take: Math.min(Math.max(take, 1), 200),
        select: {
          id: true,
          whiteUsername: true,
          blackUsername: true,
          analysis: {
            select: {
              moves: {
                select: {
                  ply: true,
                  san: true,
                  playedUci: true,
                  classification: true,
                },
              },
            },
          },
        },
      }),
    ]);

    const usernames = toUsernameSet(accounts);
    const rows = [];
    for (const game of games) {
      const white = game.whiteUsername?.trim().toLowerCase();
      const black = game.blackUsername?.trim().toLowerCase();
      const color = usernames.has(white ?? '')
        ? 'w'
        : usernames.has(black ?? '')
          ? 'b'
          : null;
      if (!color || !game.analysis) continue;
      for (const move of game.analysis.moves) {
        if ((move.ply % 2 === 0 ? 'w' : 'b') !== color) continue;
        const square = destinationSquare(move.playedUci);
        if (!square) continue;
        rows.push({
          square,
          classification: move.classification,
          gameId: game.id,
          ply: move.ply,
          san: move.san,
        });
      }
    }
    return buildHeatmap(rows);
  }

  /** Daily action counts, the current streak and the longest one. */
  async activity(userId: string, timezone?: string): Promise<ActivityReport> {
    const zone = timezone ?? (await this.timezoneOf(userId));
    const now = new Date();
    const from = new Date(now.getTime() - ACTIVITY_DAYS * 86_400_000);
    const [
      games,
      analyses,
      puzzles,
      reviews,
      book,
      endgames,
      vision,
    ] = await Promise.all([
      this.prisma.game.findMany({
        where: {
          account: { userId, purpose: 'SYNCED' },
          playedAt: { gte: from },
        },
        select: { playedAt: true },
      }),
      this.prisma.gameAnalysis.findMany({
        where: { userId, status: 'COMPLETED', completedAt: { gte: from } },
        select: { completedAt: true },
      }),
      this.prisma.puzzleSolveSession.findMany({
        where: { userId, status: 'SOLVED', completedAt: { gte: from } },
        select: { completedAt: true },
      }),
      this.prisma.reviewCard.findMany({
        where: { userId, reps: { gt: 0 }, updatedAt: { gte: from } },
        select: { updatedAt: true },
      }),
      this.prisma.openingDrill.findMany({
        where: { userId, lastTrainedAt: { gte: from } },
        select: { lastTrainedAt: true },
      }),
      this.prisma.endgameAttempt.findMany({
        where: { userId, createdAt: { gte: from } },
        select: { createdAt: true },
      }),
      this.prisma.visionResult.findMany({
        where: { userId, attempts: { gte: 10 }, createdAt: { gte: from } },
        select: { createdAt: true },
      }),
    ]);

    const byDay = new Map<string, ActivityDay>();
    const day = (date: Date | null): ActivityDay => {
      const key = localDayKey(date ?? now, zone);
      let row = byDay.get(key);
      if (!row) {
        row = emptyDay(key);
        byDay.set(key, row);
      }
      return row;
    };

    for (const row of games) if (row.playedAt) day(row.playedAt).games++;
    for (const row of analyses) if (row.completedAt) day(row.completedAt).analyses++;
    for (const row of puzzles) if (row.completedAt) day(row.completedAt).puzzles++;
    for (const row of reviews) day(row.updatedAt).reviews++;
    for (const row of book) if (row.lastTrainedAt) day(row.lastTrainedAt).book++;
    for (const row of endgames) day(row.createdAt).endgames++;
    for (const row of vision) day(row.createdAt).vision++;

    // Every day in the window is present, so the calendar keeps its shape.
    const days: ActivityDay[] = [];
    for (let offset = ACTIVITY_DAYS - 1; offset >= 0; offset--) {
      const date = new Date(now.getTime() - offset * 86_400_000);
      const key = localDayKey(date, zone);
      const row = byDay.get(key) ?? emptyDay(key);
      row.total =
        row.games +
        row.analyses +
        row.puzzles +
        row.reviews +
        row.book +
        row.endgames +
        row.vision;
      days.push(row);
    }

    // Streak: today counts when it has activity; a day still in progress does
    // not break the run, so an empty today starts the count at yesterday.
    let streak = 0;
    let index = days.length - 1;
    if (index >= 0 && days[index].total === 0) index--;
    while (index >= 0 && days[index].total > 0) {
      streak++;
      index--;
    }
    let longest = 0;
    let run = 0;
    for (const row of days) {
      run = row.total > 0 ? run + 1 : 0;
      if (run > longest) longest = run;
    }

    return {
      days,
      streak,
      longest,
      total: days.reduce((sum, row) => sum + row.total, 0),
    };
  }

  /** "Road to <target>": the trend line and the projected crossing date. */
  async forecast(userId: string, target: number): Promise<RatingForecast> {
    const rows = await this.prisma.progressSnapshot.findMany({
      where: { userId, rating: { not: null } },
      orderBy: [{ date: 'asc' }, { id: 'asc' }],
      take: 180,
      select: { date: true, rating: true },
    });
    const points = rows
      .filter((row) => row.rating !== null)
      .map((row) => ({
        date: row.date.toISOString(),
        rating: row.rating as number,
      }));
    return ratingForecast(points, target, new Date());
  }

  /** What actually happened in the last seven days. */
  async weekly(userId: string): Promise<WeeklyReport> {
    const now = new Date();
    const from = new Date(now.getTime() - WEEK_DAYS * 86_400_000);
    const [accounts, games, puzzleRows, reviewRows, bookRows, endgameRows, snapshots] =
      await Promise.all([
        this.prisma.platformAccount.findMany({
          where: { userId, purpose: 'SYNCED' },
          select: { username: true },
        }),
        this.prisma.game.findMany({
          where: {
            account: { userId, purpose: 'SYNCED' },
            playedAt: { gte: from, lte: now },
          },
          orderBy: [{ playedAt: 'desc' }, { id: 'desc' }],
          take: 200,
          select: {
            id: true,
            playedAt: true,
            result: true,
            openingName: true,
            whiteUsername: true,
            blackUsername: true,
            whiteRating: true,
            blackRating: true,
            analysis: { select: { accuracyWhite: true, accuracyBlack: true } },
          },
        }),
        this.prisma.puzzleSolveSession.findMany({
          where: { userId, status: 'SOLVED', completedAt: { gte: from } },
          select: { completedAt: true },
        }),
        this.prisma.reviewCard.findMany({
          where: { userId, reps: { gt: 0 }, updatedAt: { gte: from } },
          select: { updatedAt: true },
        }),
        this.prisma.openingDrill.findMany({
          where: { userId, lastTrainedAt: { gte: from } },
          select: { lastTrainedAt: true },
        }),
        this.prisma.endgameAttempt.findMany({
          where: { userId, createdAt: { gte: from } },
          select: { createdAt: true },
        }),
        this.prisma.progressSnapshot.findMany({
          where: { userId, date: { gte: from }, rating: { not: null } },
          orderBy: { date: 'asc' },
          select: { date: true, rating: true },
        }),
      ]);

    const usernames = toUsernameSet(accounts);
    const activity = await this.activity(userId);

    return buildWeeklyReport({
      from,
      to: now,
      games,
      colorOf: (game) => {
        const white = game.whiteUsername?.trim().toLowerCase() ?? '';
        const black = game.blackUsername?.trim().toLowerCase() ?? '';
        if (usernames.has(white)) return 'w';
        if (usernames.has(black)) return 'b';
        return null;
      },
      puzzlesSolved: puzzleRows.map((row) => ({
        at: row.completedAt ?? now,
        count: 1,
      })),
      reviewPasses: reviewRows.map((row) => ({ at: row.updatedAt, count: 1 })),
      bookPasses: bookRows
        .filter((row) => row.lastTrainedAt)
        .map((row) => ({ at: row.lastTrainedAt as Date, count: 1 })),
      endgameAttempts: endgameRows.map((row) => ({
        at: row.createdAt,
        count: 1,
      })),
      ratings: snapshots
        .filter((row) => row.rating !== null)
        .map((row) => ({ date: row.date.toISOString(), rating: row.rating as number })),
      streakDays: activity.streak,
    });
  }

  private async timezoneOf(userId: string): Promise<string> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { timezone: true },
    });
    return user?.timezone ?? 'UTC';
  }
}
