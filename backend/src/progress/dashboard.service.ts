import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CoachingService } from './coaching.service';
import type { OpeningRow, PhaseProfile, TimeTroubleProfile } from './patterns.service';
import type { Weakness } from './weaknesses';
import {
  bestHour,
  biggestSwings,
  clockReport,
  hourBuckets,
  localDayKey,
  openingRows,
  puzzleRatingTrend,
  ratingByTimeClass,
  type ClockReport,
  type GameSwing,
  type HourBucket,
  type TimeClassRatingRow,
} from './dashboard';
import { toUsernameSet } from './user-color';

export interface TrainingPlanItem {
  kind: 'review' | 'focus' | 'analyze';
  title: string;
  detail: string;
  href: string;
}

export interface TrainingPlan {
  /** The player's local day this plan is for. */
  day: string;
  reviewDue: number;
  items: TrainingPlanItem[];
}

export interface DashboardReport {
  generatedAt: string;
  games: number;
  ratingByTimeClass: TimeClassRatingRow[];
  accuracyByPhase: PhaseProfile[];
  clock: ClockReport & {
    lossesOnTime: number;
    shareOfLosses: number | null;
  };
  hours: HourBucket[];
  bestHour: { hour: number; winRate: number; games: number } | null;
  openings: OpeningRow[];
  puzzle: { rating: number; solved: number; trend: { date: string; rating: number }[] };
  swings: GameSwing[];
  plan: TrainingPlan;
}

/** Same shape and lifetime as the coaching cache: one read path, 60 seconds. */
const CACHE_TTL_MS = 60_000;
const CACHE_MAX_USERS = 100;
/** Newest clock-bearing PGNs parsed per report; older games add nothing new. */
const CLOCK_GAME_LIMIT = 80;
/** Newest completed analyses considered for the swing list. */
const SWING_GAME_LIMIT = 20;

@Injectable()
export class DashboardService {
  private readonly cache = new Map<
    string,
    { at: number; report: DashboardReport }
  >();

  constructor(
    private readonly prisma: PrismaService,
    private readonly coaching: CoachingService,
  ) {}

  async report(userId: string): Promise<DashboardReport> {
    const cached = this.cache.get(userId);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.report;

    const now = new Date();
    const [
      coaching,
      user,
      accounts,
      games,
      clockGames,
      sessions,
      reviewDue,
      analysedGames,
    ] = await Promise.all([
      this.coaching.report(userId),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { timezone: true, puzzleRating: true },
      }),
      this.prisma.platformAccount.findMany({
        where: { userId, purpose: 'SYNCED' },
        select: { username: true },
      }),
      this.prisma.game.findMany({
        where: { account: { userId, purpose: 'SYNCED' } },
        select: {
          id: true,
          playedAt: true,
          timeClass: true,
          result: true,
          openingName: true,
          whiteUsername: true,
          blackUsername: true,
          whiteRating: true,
          blackRating: true,
          analysis: {
            select: { accuracyWhite: true, accuracyBlack: true },
          },
        },
      }),
      this.prisma.game.findMany({
        where: {
          account: { userId, purpose: 'SYNCED' },
          pgn: { contains: '%clk' },
        },
        orderBy: { playedAt: 'desc' },
        take: CLOCK_GAME_LIMIT,
        select: { pgn: true, whiteUsername: true, blackUsername: true },
      }),
      this.prisma.puzzleSolveSession.findMany({
        where: { userId, status: 'SOLVED' },
        orderBy: { completedAt: 'asc' },
        select: {
          puzzleId: true,
          completedAt: true,
          hintLevel: true,
          puzzle: { select: { rating: true } },
        },
      }),
      this.prisma.reviewCard.count({
        where: { userId, dueAt: { lte: now } },
      }),
      this.prisma.game.findMany({
        where: {
          account: { userId, purpose: 'SYNCED' },
          analysis: { is: { status: 'COMPLETED' } },
        },
        orderBy: { playedAt: 'desc' },
        take: SWING_GAME_LIMIT,
        select: {
          id: true,
          playedAt: true,
          timeClass: true,
          result: true,
          openingName: true,
          whiteUsername: true,
          blackUsername: true,
          whiteRating: true,
          blackRating: true,
          analysis: {
            select: {
              accuracyWhite: true,
              accuracyBlack: true,
              moves: {
                orderBy: { ply: 'asc' },
                select: {
                  ply: true,
                  san: true,
                  evalBefore: true,
                  evalAfter: true,
                  centipawnLoss: true,
                  classification: true,
                },
              },
            },
          },
        },
      }),
    ]);

    const timezone = user?.timezone ?? 'UTC';
    const usernames = toUsernameSet(accounts);
    const hours = hourBuckets(games, usernames, timezone);
    const clock = clockReport(clockGames, usernames);
    const timeTrouble: TimeTroubleProfile | undefined =
      coaching.patterns.timeTrouble;
    const puzzle = puzzleRatingTrend(
      sessions.map((session) => ({
        puzzleId: session.puzzleId,
        completedAt: session.completedAt,
        hintLevel: session.hintLevel,
        puzzleRating: session.puzzle.rating,
      })),
      user?.puzzleRating ?? 1200,
    );

    const report: DashboardReport = {
      generatedAt: now.toISOString(),
      games: games.length,
      ratingByTimeClass: ratingByTimeClass(games, usernames),
      accuracyByPhase: coaching.patterns.phaseProfile.map((phase) => ({
        ...phase,
        accuracy: phase.accuracy ?? null,
      })),
      clock: {
        ...clock,
        lossesOnTime: timeTrouble?.lossesOnTime ?? 0,
        shareOfLosses: timeTrouble?.shareOfLosses ?? null,
      },
      hours,
      bestHour: bestHour(hours),
      openings: openingRows(games, usernames),
      puzzle,
      swings: biggestSwings(analysedGames, usernames),
      plan: this.buildPlan({
        day: localDayKey(now, timezone),
        reviewDue,
        weaknesses: coaching.weaknesses,
      }),
    };

    this.remember(userId, report);
    return report;
  }

  /** The archive changed: the next read must recompute. */
  invalidate(userId: string): void {
    this.cache.delete(userId);
  }

  /**
   * A small, ordered set of things to do today. The top weakness supplies the
   * practice step; its drill theme becomes its own item only when the focus
   * item does not already link there. A player with no weakness and nothing
   * due gets one honest next step instead of an empty panel.
   */
  private buildPlan(input: {
    day: string;
    reviewDue: number;
    weaknesses: Weakness[];
  }): TrainingPlan {
    const items: TrainingPlanItem[] = [];
    if (input.reviewDue > 0) {
      items.push({
        kind: 'review',
        title: `${input.reviewDue} review card${input.reviewDue === 1 ? '' : 's'} due`,
        detail: 'Positions from your own games, scheduled by the review queue.',
        href: '/review',
      });
    }

    const focus = input.weaknesses[0];
    const drillHref = focus?.coaching.drillTheme
      ? `/puzzles?theme=${encodeURIComponent(focus.coaching.drillTheme)}`
      : null;
    if (focus) {
      items.push({
        kind: 'focus',
        title: focus.title,
        detail: focus.coaching.practice,
        href: drillHref ?? '/progress',
      });
    }
    if (items.length === 0) {
      items.push({
        kind: 'analyze',
        title: 'Analyse a recent game',
        detail:
          'One completed analysis fills the accuracy, swing and review panels.',
        href: '/library',
      });
    }

    return {
      day: input.day,
      reviewDue: input.reviewDue,
      items: items.slice(0, 3),
    };
  }

  private remember(userId: string, report: DashboardReport): void {
    if (this.cache.size >= CACHE_MAX_USERS && !this.cache.has(userId)) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    this.cache.set(userId, { at: Date.now(), report });
  }
}
