/**
 * The win-probability accuracy model, shared by game analysis and the
 * progress report so a phase's accuracy uses the same math as the game's.
 *
 * The decay curve is Lichess's published accuracy curve
 * (`103.1668 * exp(-0.04354 * x) - 3.1669`); its input is a drop in **win
 * percentage points**, not raw centipawns. Feeding it centipawn loss turns one
 * 4.5-pawn blunder into a single-digit accuracy for the whole game.
 */

/**
 * White's expected score (win percentage, 0–100) for a white-centric pawn
 * evaluation. Logistic mapping, clamped to ±20 pawns so mate scores stay
 * finite.
 */
export function winPercent(whitePawns: number): number {
  const cp = Math.max(-2000, Math.min(2000, whitePawns * 100));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

/** One move's accuracy (0–100) from its before/after white-centric evals. */
export function moveAccuracy(evalBefore: number, evalAfter: number): number {
  const lost = Math.abs(winPercent(evalBefore) - winPercent(evalAfter));
  const score = 103.1668 * Math.exp(-0.04354 * lost) - 3.1669;
  return Math.min(100, Math.max(0, score));
}
