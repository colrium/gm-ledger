/**
 * "Guess your move" (frontend Milestone 44, backend Milestone 42). The user
 * sees their own position at their first error and proposes a move before the
 * engine answers. The server scores the guess; this module holds the rule.
 */

/** A guess has to beat the move played by more than this to count. */
export const BETTER_MARGIN_CP = 20;
/** Errors worth stopping at. A GOOD move is not a lesson. */
export const GUESS_CLASSES = ['INACCURACY', 'MISTAKE', 'BLUNDER'];

export interface GuessComparison {
  /** Player-perspective centipawns for each candidate; null when unjudged. */
  guessCp: number | null;
  bestCp: number | null;
  playedCp: number | null;
  /** True when the guess is clearly better than what was played. */
  better: boolean;
  /** What the guess gave up against the engine's first choice, >= 0. */
  lossCp: number | null;
  /** `great`, `equal`, `behind` or `worse`, for the panel copy. */
  verdict: 'great' | 'equal' | 'behind' | 'worse' | 'unknown';
}

export function compareGuess(input: {
  guessCp: number | null;
  bestCp: number | null;
  playedCp: number | null;
}): GuessComparison {
  const { guessCp, bestCp, playedCp } = input;
  if (guessCp === null) {
    return {
      guessCp,
      bestCp,
      playedCp,
      better: false,
      lossCp: null,
      verdict: 'unknown',
    };
  }
  const lossCp =
    bestCp === null ? null : Math.max(0, Math.round(bestCp - guessCp));
  const better =
    playedCp === null ? lossCp === null || lossCp <= BETTER_MARGIN_CP : guessCp > playedCp + BETTER_MARGIN_CP;

  let verdict: GuessComparison['verdict'];
  if (lossCp === null) verdict = better ? 'great' : 'unknown';
  else if (lossCp <= BETTER_MARGIN_CP) verdict = 'great';
  else if (better) verdict = 'equal';
  else if (playedCp !== null && guessCp > playedCp) verdict = 'behind';
  else verdict = 'worse';

  return { guessCp, bestCp, playedCp, better, lossCp, verdict };
}

/** Clamp a mate score to a comparable centipawn value. */
export function clampScore(cp: number | null | undefined, mate?: number | null): number | null {
  if (mate !== undefined && mate !== null) return mate > 0 ? 2000 : -2000;
  return cp ?? null;
}
