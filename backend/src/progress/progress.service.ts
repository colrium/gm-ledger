import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import type { ProgressSnapshot } from '@prisma/client';
import { CoachingService } from './coaching.service';
import { DashboardService } from './dashboard.service';

@Injectable()
export class ProgressService {
  private readonly logger = new Logger(ProgressService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly coaching: CoachingService,
    private readonly dashboard: DashboardService,
  ) {}

  /**
   * Daily snapshot upsert for a user (rating, accuracy, win rate). Derived
   * fields are `null` (not `undefined`) when the day has nothing to measure:
   * Prisma reads `undefined` as "leave the old value", which would keep a
   * stale accuracy on a day that was rebuilt without one.
   */
  async upsertSnapshot(input: {
    userId: string;
    date: Date;
    rating?: number | null;
    averageAccuracy?: number | null;
    blunderRate?: number | null;
    winRate?: number | null;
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

  /**
   * Snapshot timeline for charts: the newest `take` rows, returned oldest
   * first. Ordering by date desc before the limit matters now that a backfill
   * can produce hundreds of per-day rows.
   */
  async timeline(userId: string, take = 90) {
    const rows = await this.prisma.progressSnapshot.findMany({
      where: { userId },
      orderBy: { date: 'desc' },
      take,
    });
    return rows.reverse();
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
   * Rebuild today's `ProgressSnapshot` from the games played today. Run
   * nightly via cron, or on demand (`POST /api/progress/snapshot`).
   *
   * A day with no games is a no-op: there is nothing to measure, and an empty
   * row would put a meaningless point in the chart. If an older pass left a
   * zero-game row behind it is removed, so the timeline only holds played days.
   */
  async recordSnapshotForUser(userId: string) {
    const timezone = await this.timezoneFor(userId);
    return this.recordDay(userId, this.localDay(new Date(), timezone), timezone);
  }

  /**
   * Rebuild one UTC day's row from the games played that day. A day with no
   * games is a no-op: there is nothing to measure, and an empty row would put
   * a meaningless point in the chart. If an older pass left a zero-game row it
   * is removed, so the timeline only holds days that were played.
   */
  private async recordDay(userId: string, day: string, timezone: string) {
    const accounts = await this.prisma.platformAccount.findMany({
      where: { userId, purpose: 'SYNCED' },
      select: { username: true },
    });
    const usernames = new Set(accounts.map((a) => a.username.toLowerCase()));

    const start = new Date(`${day}T00:00:00.000Z`);
    // A local day spans at most 26 hours of UTC (offsets run -12..+14). The
    // window is deliberately wider than that, then filtered by the player's
    // own calendar day so the row means "the day they played".
    const windowStart = new Date(start.getTime() - 14 * 3_600_000);
    const windowEnd = new Date(start.getTime() + 38 * 3_600_000);
    const games = await this.prisma.game.findMany({
      where: {
        account: { userId },
        playedAt: { gte: windowStart, lt: windowEnd },
      },
      include: {
        analysis: { include: { _count: { select: { moves: true } } } },
      },
    });
    const dayGames = games.filter(
      (game) => game.playedAt && this.localDay(game.playedAt, timezone) === day,
    );
    if (dayGames.length === 0) {
      await this.prisma.progressSnapshot.deleteMany({
        where: { userId, date: start, gamesPlayed: 0 },
      });
      return null;
    }
    return this.upsertSnapshot({
      userId,
      date: start,
      ...this.summarize(dayGames, usernames),
    });
  }

  /**
   * The player's local calendar day key (`2026-11-28`), from their stored IANA
   * timezone. An unknown zone falls back to UTC instead of guessing an offset.
   */
  private localDay(date: Date, timezone: string): string {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(date);
      const get = (type: string) =>
        parts.find((part) => part.type === type)?.value ?? '';
      return `${get('year')}-${get('month')}-${get('day')}`;
    } catch {
      return date.toISOString().slice(0, 10);
    }
  }

  /** The player's stored IANA timezone, or UTC when they have not set one. */
  private async timezoneFor(userId: string): Promise<string> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { timezone: true },
    });
    return user?.timezone || 'UTC';
  }

  /**
   * Rebuild one row per UTC day that has games, so a freshly imported archive
   * shows a trend straight away instead of a single point. Idempotent: each
   * day is upserted with the same math as the live rollup, and days without
   * games are left untouched (they keep whatever a real snapshot wrote).
   */
  async backfillSnapshots(userId: string, timezone?: string): Promise<{ days: number }> {
    const { usernames, games } = await this.loadArchive(userId);
    const zone = timezone ?? (await this.timezoneFor(userId));

    const byDay = new Map<string, typeof games>();
    for (const game of games) {
      if (!game.playedAt) continue;
      const day = this.localDay(game.playedAt, zone);
      const bucket = byDay.get(day);
      if (bucket) bucket.push(game);
      else byDay.set(day, [game]);
    }

    for (const day of [...byDay.keys()].sort()) {
      await this.upsertSnapshot({
        userId,
        date: new Date(`${day}T00:00:00.000Z`),
        ...this.summarize(byDay.get(day) ?? [], usernames),
      });
    }
    return { days: byDay.size };
  }

  /** Everything a snapshot needs: the user's usernames and their games. */
  private async loadArchive(userId: string) {
    const accounts = await this.prisma.platformAccount.findMany({
      where: { userId, purpose: 'SYNCED' },
      select: { username: true },
    });
    const usernames = new Set(accounts.map((a) => a.username.toLowerCase()));
    const games = await this.prisma.game.findMany({
      where: { account: { userId, purpose: 'SYNCED' } },
      include: {
        analysis: { include: { _count: { select: { moves: true } } } },
      },
    });
    return { usernames, games };
  }

  /** Aggregate a set of games into one day's snapshot fields. */
  private summarize(
    games: Array<{
      pgn?: string | null;
      result: string | null;
      whiteUsername?: string | null;
      blackUsername?: string | null;
      whiteRating?: number | null;
      blackRating?: number | null;
      analysis?: {
        accuracyWhite: number | null;
        accuracyBlack: number | null;
        blunderCount: number;
        mistakeCount: number;
        inaccuracyCount: number;
        _count?: { moves: number };
      } | null;
    }>,
    usernames: Set<string>,
  ) {
    const gamesPlayed = games.length;
    const wins = games.filter((g) => g.result === 'WIN').length;
    const decisive = games.filter(
      (g) => g.result === 'WIN' || g.result === 'LOSS',
    ).length;

    const accuracies: number[] = [];
    const ratings: number[] = [];
    let blunders = 0;
    let analyzedMoves = 0;
    for (const game of games) {
      const color = this.userColor(game, usernames);
      const rating = this.playerRating(game, color);
      if (rating !== null) ratings.push(rating);
      const analysis = game.analysis;
      if (!analysis) continue;
      const acc =
        color === 'b' ? analysis.accuracyBlack : analysis.accuracyWhite;
      if (acc !== null && acc !== undefined) accuracies.push(acc);
      blunders += analysis.blunderCount;
      // The denominator is every analyzed ply for the game, not just the
      // classified errors — a "rate" over errors alone understates the habit.
      analyzedMoves += analysis._count?.moves ?? 0;
    }

    return {
      rating: ratings.length
        ? Math.round(ratings.reduce((a, b) => a + b, 0) / ratings.length)
        : null,
      averageAccuracy: accuracies.length
        ? accuracies.reduce((a, b) => a + b, 0) / accuracies.length
        : null,
      blunderRate: analyzedMoves
        ? Math.round((blunders / analyzedMoves) * 1000) / 10
        : null,
      // Percent (0–100), matching what the dashboard renders.
      winRate: decisive ? Math.round((wins / decisive) * 1000) / 10 : null,
      gamesPlayed,
    };
  }

  /**
   * The player's own rating for a game. Imported rows carry it in columns;
   * archives imported before those columns existed still have the Elo in the
   * PGN headers, so read that as the fallback instead of requiring a re-sync.
   */
  private playerRating(
    game: {
      pgn?: string | null;
      whiteRating?: number | null;
      blackRating?: number | null;
    },
    color: 'w' | 'b' | null,
  ): number | null {
    if (color === null) return null;
    const stored = color === 'b' ? game.blackRating : game.whiteRating;
    if (stored !== null && stored !== undefined) return stored;
    const header = color === 'b' ? 'BlackElo' : 'WhiteElo';
    for (const line of (game.pgn ?? '').split('\n')) {
      if (!line.startsWith(`[${header} `)) continue;
      const raw = line.slice(line.indexOf('"') + 1, line.lastIndexOf('"'));
      const elo = Number(raw);
      if (Number.isFinite(elo) && elo > 0) return Math.round(elo);
    }
    return null;
  }

  /** Running rebuild per user, so concurrent triggers share one run. */
  private readonly runs = new Map<string, Promise<void>>();
  /** Target queued while a run is in flight: a day, or null for a full rebuild. */
  private readonly queued = new Map<string, string | null>();

  /**
   * Best-effort snapshot for "the archive just changed". A completed analysis
   * passes the game's `playedAt`, so only that day is rebuilt; an import has
   * no day and rebuilds every played day. The instant is queued (not a day
   * string) because the day depends on the player's timezone, which is read
   * inside the run.
   *
   * One run per user at a time. A trigger arriving mid-run queues exactly one
   * follow-up pass, so a change that landed after the read is not lost; when the
   * queued target is a different day than the one being written, the follow-up
   * widens to a full rebuild (one pass writes one day). The nightly job is the
   * backstop.
   */
  snapshotAfterChange(userId: string, playedAt?: Date | null): Promise<void> {
    const target = playedAt ? playedAt.toISOString() : null;
    const inFlight = this.runs.get(userId);
    if (inFlight) {
      const queued = this.queued.get(userId);
      // Nothing queued yet, or the same target: keep the follow-up narrow.
      if (queued === undefined || queued === target) this.queued.set(userId, target);
      else this.queued.set(userId, null);
      return inFlight;
    }
    const run = this.drainSnapshotChanges(userId, target);
    this.runs.set(userId, run);
    return run;
  }

  /** One pass per queued target; each pass refreshes the coaching report. */
  private async drainSnapshotChanges(
    userId: string,
    first: string | null,
  ): Promise<void> {
    let target = first;
    for (;;) {
      this.queued.delete(userId);
      try {
        const timezone = await this.timezoneFor(userId);
        if (target === null) await this.backfillSnapshots(userId, timezone);
        else {
          await this.recordDay(
            userId,
            this.localDay(new Date(target), timezone),
            timezone,
          );
        }
      } catch (err) {
        this.logger.warn(
          `Snapshot after change failed for user ${userId}: ${(err as Error).message}`,
        );
      }
      // Once per pass, after the write: the report is read from the rows.
      await this.refreshCoaching(userId);
      if (!this.queued.has(userId)) break;
      // `has` just ruled out a missing entry, so this is an instant or a full
      // pass.
      target = this.queued.get(userId) ?? null;
    }
    // Released before this promise settles, so a trigger arriving right after
    // the loop starts a fresh run rather than joining a finished one.
    this.runs.delete(userId);
  }

  /** The archive changed: drop the cached report and bootstrap goals once. */
  private async refreshCoaching(userId: string): Promise<void> {
    this.coaching.invalidate(userId);
    this.dashboard.invalidate(userId);
    try {
      await this.coaching.ensureBootstrapGoals(userId);
    } catch (err) {
      this.logger.warn(
        `Goal bootstrap after snapshot failed for user ${userId}: ${(err as Error).message}`,
      );
    }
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
