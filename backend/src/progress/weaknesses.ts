import type { GamePhase, PatternReport } from './patterns.service';

export type WeaknessSeverity = 'high' | 'medium' | 'low';

export type WeaknessKind =
  | 'time-trouble'
  | 'tilt'
  | 'blunder-square'
  | 'phase'
  | 'opening'
  | 'accuracy';

export interface Weakness {
  /** Stable id, also used as the goal target when adopted. */
  id: string;
  kind: WeaknessKind;
  title: string;
  /** What the engine measured, in the player's own archive. */
  detail: string;
  severity: WeaknessSeverity;
  evidence: {
    games?: number;
    moves?: number;
    blunders?: number;
    lossesOnTime?: number;
    shareOfLosses?: number | null;
    winRate?: number | null;
    accuracy?: number | null;
    sampleGameIds: string[];
  };
  coaching: {
    /** Why this costs games, tied to the measurement above. */
    why: string;
    /** One concrete thing to practise this week. */
    practice: string;
    /** Lichess puzzle theme that drills it, when one fits. */
    drillTheme?: string;
  };
}

const PHASE_PRACTICE: Record<GamePhase, string> = {
  opening:
    'Play ten games where you spend the first minute recalling the plans of your chosen line instead of improvising move three onward. Review each game to ply 16 with the engine.',
  middlegame:
    'Before every forcing move, write down the opponent’s best reply. Do twenty tactics puzzles with that question as the only rule, then review one middlegame you lost.',
  endgame:
    'Drill one endgame family (king and pawn, rook and pawn, or minor-piece endings) until you can state the drawing or winning method before calculating.',
};

const SEVERITY_RANK: Record<WeaknessSeverity, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

/** Percent share of decisive losses that ended on the clock. */
function shareOfLosses(report: PatternReport): number | null {
  return report.timeTrouble?.shareOfLosses ?? null;
}

/**
 * Deterministic weakness profile over the stored pattern report. Pure and
 * unit-tested: one rule per detectable habit, each with the evidence that
 * triggered it and a concrete practice step. Ranked most severe first; ties
 * keep the rule order (time trouble, blunder square, phase, opening, accuracy).
 */
export function buildWeaknesses(report: PatternReport): Weakness[] {
  // Tilt is measured on results, not on analysed moves, so it can stand alone
  // for a player who has synced games but not analysed any yet.
  const tiltFinding = report.tilt?.finding ?? null;
  if (report.gamesAnalyzed === 0 && !tiltFinding) return [];
  const out: Weakness[] = [];

  const clock = report.timeTrouble;
  const clockShare = shareOfLosses(report);
  if (clock && clock.lossesOnTime >= 2 && (clockShare ?? 0) >= 25) {
    out.push({
      id: 'time-trouble',
      kind: 'time-trouble',
      title: `The clock is deciding ${clock.lossesOnTime} of your games`,
      detail: `${clock.lossesOnTime} of your decisive losses ended on time${
        clockShare !== null ? ` (${clockShare}% of losses)` : ''
      } across ${clock.games} games.`,
      severity:
        clock.lossesOnTime >= 4 || (clockShare ?? 0) >= 50 ? 'high' : 'medium',
      evidence: {
        games: clock.games,
        lossesOnTime: clock.lossesOnTime,
        shareOfLosses: clockShare,
        sampleGameIds: clock.sampleGameIds,
      },
      coaching: {
        why:
          'A game lost on the clock was not lost to calculation. It was lost because there was no time left to calculate at all — a habit that repeats regardless of how well you play the position.',
        practice:
          'Play five games with a longer control and aim to reach move 20 with at least half your clock. When a position is quiet, move within ten seconds and bank the time for the critical phase.',
      },
    });
  }

  // Tilt is reported only when the backend's own two-proportion test found a
  // significant association. The wording stays associative: never "caused by".
  if (tiltFinding) {
    const delta = Math.round(Math.abs(tiltFinding.delta));
    out.push({
      id: `tilt:${tiltFinding.id}`,
      kind: 'tilt',
      title: tiltFinding.title,
      detail: tiltFinding.detail,
      severity:
        delta >= 20 || tiltFinding.pValue < 0.01 ? 'high' : 'medium',
      evidence: {
        games: tiltFinding.games,
        winRate: tiltFinding.winRate,
        sampleGameIds: tiltFinding.evidenceGameIds,
      },
      coaching: {
        why: `This is an association measured in your own archive (p=${tiltFinding.pValue}), not proof of cause: those games also share an opponent, a mood and a time budget.`,
        practice:
          'Stop after two losses: take a short break, review one game, and start a fresh session when you come back.',
      },
    });
  }

  const square = [...report.blunderSquares].sort((a, b) => b.count - a.count)[0];
  if (square && square.count >= 2) {
    out.push({
      id: `square:${square.square}`,
      kind: 'blunder-square',
      title: `Blunders cluster on ${square.square}`,
      detail: `${square.count} blunders landed on ${square.square} across ${report.gamesAnalyzed} analyzed games.`,
      severity: square.count >= 4 ? 'high' : 'medium',
      evidence: {
        games: report.gamesAnalyzed,
        blunders: square.count,
        sampleGameIds: square.sampleGameIds ?? [],
      },
      coaching: {
        why: `A repeated destination square is a repeated blind spot, not bad luck: the same square keeps being treated as safe when it is not.`,
        practice: `Before any move onto ${square.square}, name the enemy piece that can reach it. Drill loose-piece and hanging-piece motifs until the check is automatic.`,
        drillTheme: 'hangingPiece',
      },
    });
  }

  const worstPhase = [...report.phaseProfile].sort(
    (a, b) => b.avgCentipawnLoss - a.avgCentipawnLoss,
  )[0];
  if (worstPhase && worstPhase.moves >= 5 && worstPhase.avgCentipawnLoss >= 60) {
    out.push({
      id: `phase:${worstPhase.phase}`,
      kind: 'phase',
      title: `The ${worstPhase.phase} is where you lose the most`,
      detail: `Averaging ${worstPhase.avgCentipawnLoss} centipawns lost per ${worstPhase.phase} move (${worstPhase.blunderRate}% blunder rate) over ${worstPhase.moves} moves.`,
      severity:
        worstPhase.avgCentipawnLoss >= 100
          ? 'high'
          : worstPhase.avgCentipawnLoss >= 75
            ? 'medium'
            : 'low',
      evidence: {
        games: report.gamesAnalyzed,
        moves: worstPhase.moves,
        sampleGameIds: worstPhase.sampleGameIds ?? [],
      },
      coaching: {
        why: `The error rate is concentrated in the ${worstPhase.phase}, so that is where review and practice buy the most rating.`,
        practice: PHASE_PRACTICE[worstPhase.phase],
        drillTheme: worstPhase.phase,
      },
    });
  }

  const weakOpening = report.openings
    .filter((o) => o.games >= 3 && o.winRate !== null && o.winRate < 40)
    .sort((a, b) => (a.winRate ?? 100) - (b.winRate ?? 100))[0];
  if (weakOpening) {
    out.push({
      id: `opening:${weakOpening.name}`,
      kind: 'opening',
      title: `${weakOpening.name} is not holding up`,
      detail: `${weakOpening.wins}W–${weakOpening.draws}D–${weakOpening.losses}L in ${weakOpening.games} games (${weakOpening.winRate}% win rate).`,
      severity: (weakOpening.winRate ?? 100) < 25 ? 'high' : 'medium',
      evidence: {
        games: weakOpening.games,
        winRate: weakOpening.winRate,
        sampleGameIds: weakOpening.sampleGameIds ?? [],
      },
      coaching: {
        why: `You are scoring below 40% in this line, so opponents are getting a comfortable position before the middlegame starts.`,
        practice: `Learn the first 10 moves of ${weakOpening.name} and the one plan behind them. Play the line in three games and review where you first left the plan.`,
        drillTheme: 'opening',
      },
    });
  }

  const accuracy = report.accuracy?.average ?? null;
  if (
    accuracy !== null &&
    (report.accuracy?.games ?? 0) >= 2 &&
    accuracy < 75
  ) {
    out.push({
      id: 'accuracy:average',
      kind: 'accuracy',
      title: 'One-move oversights are costing you',
      detail: `Average accuracy of ${accuracy}% across ${report.accuracy?.games} analyzed games.`,
      severity: accuracy < 65 ? 'high' : 'medium',
      evidence: {
        games: report.accuracy?.games,
        accuracy,
        sampleGameIds: [],
      },
      coaching: {
        why:
          'Accuracy in this range usually means a small number of unforced errors, not a lack of opening knowledge: the position was playable until one move was not checked.',
        practice:
          'Before every move, ask two questions out loud: what changed, and what is my opponent threatening? Do twenty one-move tactics puzzles with the same two questions.',
        drillTheme: 'oneMove',
      },
    });
  }

  return out.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
}
