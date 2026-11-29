import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PatternsService, type PatternReport } from './patterns.service';
import { SuggestionsService, type Suggestion } from './suggestions.service';
import { buildWeaknesses, type Weakness } from './weaknesses';

/** Everything the dashboard's coaching column needs, in one payload. */
export interface CoachingReport {
  patterns: PatternReport;
  /** Ranked weaknesses with evidence and a practice step each. */
  weaknesses: Weakness[];
  suggestions: Suggestion[];
}

/**
 * Building the report replays every analyzed game, so the dashboard read path
 * (patterns + weaknesses + suggestions) shares one computation and one cache
 * entry per user. Entries are dropped when the archive changes (the snapshot
 * write path calls `invalidate`) and otherwise expire after a minute, so a
 * missed invalidation cannot pin stale numbers for long.
 */
const CACHE_TTL_MS = 60_000;
/** One report per user is small, but keep a bound for long-lived processes. */
const CACHE_MAX_USERS = 100;

@Injectable()
export class CoachingService {
  private readonly logger = new Logger(CoachingService.name);
  private readonly cache = new Map<
    string,
    { at: number; report: CoachingReport }
  >();

  constructor(
    private readonly prisma: PrismaService,
    private readonly patterns: PatternsService,
    private readonly suggestions: SuggestionsService,
  ) {}

  /** Read-only: computes and caches; never writes a goal. */
  async report(userId: string): Promise<CoachingReport> {
    const cached = this.cache.get(userId);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.report;

    const patterns = await this.patterns.report(userId);
    const weaknesses = buildWeaknesses(patterns);
    const suggestions = this.suggestions
      .buildRules(patterns)
      .sort((a, b) => a.priority - b.priority);
    const report: CoachingReport = { patterns, weaknesses, suggestions };
    this.remember(userId, report);
    return report;
  }

  /** The archive changed: the next read must recompute. */
  invalidate(userId: string): void {
    this.cache.delete(userId);
  }

  /**
   * Bootstrap goals for a user who has none, from the top actionable
   * suggestions. Deliberately on the write path (after a snapshot): a GET must
   * not create rows. The ACTIVE-goal count keeps this cheap — once a user has
   * a goal, no report is built.
   */
  async ensureBootstrapGoals(userId: string): Promise<number> {
    const active = await this.prisma.coachingGoal.count({
      where: { userId, status: 'ACTIVE' },
    });
    if (active > 0) return 0;
    const { suggestions } = await this.report(userId);
    const seeded = await this.suggestions.seedGoals(userId, suggestions);
    if (seeded > 0) {
      this.logger.log(`Seeded ${seeded} goal(s) for user ${userId}`);
    }
    return seeded;
  }

  private remember(userId: string, report: CoachingReport): void {
    if (this.cache.size >= CACHE_MAX_USERS && !this.cache.has(userId)) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    this.cache.set(userId, { at: Date.now(), report });
  }
}
