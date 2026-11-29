import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PatternsService, type PatternReport } from './patterns.service';

export interface Suggestion {
  title: string;
  detail: string;
  priority: number; // lower = more important
  kind: string;
  /**
   * Lichess puzzle theme that drills this weakness (verbatim theme name, so
   * `GET /api/puzzles/next?theme=` accepts it). Absent for `info` suggestions.
   */
  puzzleTheme?: string;
}

/**
 * Suggestion engine v1: deterministic rules over the pattern report.
 * Top actionable suggestions are persisted as `CoachingGoal` seeds
 * (skipped when an ACTIVE goal with the same title already exists).
 */
@Injectable()
export class SuggestionsService {
  private readonly logger = new Logger(SuggestionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly patterns: PatternsService,
  ) {}

  async suggest(userId: string): Promise<{ suggestions: Suggestion[]; seeded: number }> {
    const report = await this.patterns.report(userId);
    const suggestions = this.buildRules(report);
    suggestions.sort((a, b) => a.priority - b.priority);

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
          data: { userId, title: s.title, description: s.detail },
        });
        seeded++;
      } catch (err) {
        this.logger.warn(`Goal seed failed: ${(err as Error).message}`);
      }
    }
    return { suggestions, seeded };
  }

  /** Pure rule evaluation — unit-testable without a database. */
  buildRules(report: PatternReport): Suggestion[] {
    const out: Suggestion[] = [];

    if (report.gamesAnalyzed === 0) {
      return [
        {
          title: 'Sync and analyze your first games',
          detail: 'Link a platform account, import games, and run analysis to unlock patterns.',
          priority: 0,
          kind: 'info',
        },
      ];
    }

    const worstPhase = [...report.phaseProfile].sort(
      (a, b) => b.avgCentipawnLoss - a.avgCentipawnLoss,
    )[0];
    if (worstPhase && worstPhase.moves >= 5 && worstPhase.avgCentipawnLoss >= 60) {
      out.push({
        title: `Tighten up your ${worstPhase.phase} play`,
        detail: `Averaging ${worstPhase.avgCentipawnLoss} centipawns lost per ${worstPhase.phase} move across ${worstPhase.moves} moves — review ${worstPhase.phase} mistakes first.`,
        priority: 1,
        kind: 'phase',
        // The three phase names are also Lichess puzzle themes.
        puzzleTheme: worstPhase.phase,
      });
    }

    const topSquare = report.blunderSquares[0];
    if (topSquare && topSquare.count >= 2) {
      out.push({
        title: `Blunders cluster on ${topSquare.square}`,
        detail: `${topSquare.count} blunders landed on ${topSquare.square}. Drill tactics motifs around that square and double-check moves landing there.`,
        priority: 2,
        kind: 'blunder-square',
        puzzleTheme: 'hangingPiece',
      });
    }

    const weakOpening = report.openings
      .filter((o) => o.games >= 3 && o.winRate !== null && o.winRate < 40)
      .sort((a, b) => (a.winRate ?? 100) - (b.winRate ?? 100))[0];
    if (weakOpening) {
      out.push({
        title: `Review your ${weakOpening.name}`,
        detail: `${weakOpening.wins}W–${weakOpening.losses}L across ${weakOpening.games} games (${weakOpening.winRate}% win rate). Study the key plans and typical tactics for this line.`,
        priority: 3,
        kind: 'opening',
        puzzleTheme: 'opening',
      });
    }

    const accuracies = report.openings.flatMap((o) =>
      o.avgAccuracy !== null ? [o.avgAccuracy] : [],
    );
    const avg = accuracies.length
      ? accuracies.reduce((a, b) => a + b, 0) / accuracies.length
      : null;
    if (avg !== null && avg < 75) {
      out.push({
        title: 'Cut the simple blunders',
        detail: `Average accuracy of ${Math.round(avg * 10) / 10}% points to one-move oversights. Before each move, ask: what changed, and what is my opponent threatening?`,
        priority: 4,
        kind: 'accuracy',
        puzzleTheme: 'oneMove',
      });
    }

    if (out.length === 0) {
      out.push({
        title: 'Solid baseline — keep the volume up',
        detail: 'No dominant weakness in the current sample. Play more rated games so subtler patterns can emerge.',
        priority: 10,
        kind: 'info',
      });
    }
    return out;
  }
}
