import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { PatternReport } from './patterns.service';
import { buildWeaknesses } from './weaknesses';

export interface Suggestion {
  /** Stable id (`kind:key`); also the goal target when adopted. */
  id: string;
  title: string;
  detail: string;
  priority: number; // lower = more important
  kind: string;
  /**
   * Lichess puzzle theme that drills this weakness (verbatim theme name, so
   * `GET /api/puzzles/next?theme=` accepts it). Absent for `info` suggestions.
   */
  puzzleTheme?: string;
  /** The weakness this suggestion coaches (same as `id` for actionable ones). */
  weaknessId?: string;
}

/**
 * Suggestion engine: one tailored suggestion per detected weakness, in the
 * weakness profile's severity order. Detection lives in `weaknesses.ts`; this
 * service only adds the feed shape and the goal-seeding write.
 */
@Injectable()
export class SuggestionsService {
  private readonly logger = new Logger(SuggestionsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Persist the top actionable suggestions as ACTIVE goals, skipping titles
   * that are already active. Called from the write path only — never a GET.
   */
  async seedGoals(userId: string, suggestions: Suggestion[]): Promise<number> {
    let seeded = 0;
    for (const s of suggestions.slice(0, 3)) {
      if (s.kind === 'info') continue;
      const existing = await this.prisma.coachingGoal.findFirst({
        where: { userId, title: s.title, status: 'ACTIVE' },
        select: { id: true },
      });
      if (existing) continue;
      try {
        await this.prisma.coachingGoal.create({
          data: {
            userId,
            title: s.title,
            description: s.detail,
            // The same id the dashboard gives the suggestion, so a seeded goal
            // renders as already adopted instead of inviteable a second time.
            target: s.id,
          },
        });
        seeded++;
      } catch (err) {
        this.logger.warn(`Goal seed failed: ${(err as Error).message}`);
      }
    }
    return seeded;
  }

  /** Pure rule evaluation — unit-testable without a database. */
  buildRules(report: PatternReport): Suggestion[] {
    if (report.gamesAnalyzed === 0) {
      return [
        {
          id: 'info:first-games',
          title: 'Sync and analyze your first games',
          detail: 'Link a platform account, import games, and run analysis to unlock patterns.',
          priority: 0,
          kind: 'info',
        },
      ];
    }

    const out: Suggestion[] = buildWeaknesses(report)
      .slice(0, 3)
      .map((weakness, index) => ({
        id: weakness.id,
        weaknessId: weakness.id,
        title: weakness.title,
        detail: weakness.detail,
        priority: index + 1,
        kind: weakness.kind,
        ...(weakness.coaching.drillTheme
          ? { puzzleTheme: weakness.coaching.drillTheme }
          : {}),
      }));

    if (out.length === 0) {
      out.push({
        id: 'info:baseline',
        title: 'Solid baseline — keep the volume up',
        detail:
          'No dominant weakness in the current sample. Play more rated games so subtler patterns can emerge.',
        priority: 10,
        kind: 'info',
      });
    }
    return out;
  }
}
