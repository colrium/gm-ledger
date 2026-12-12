/**
 * Estimated rating for one colour in one analysed game.
 *
 * The estimate comes from the colour's average centipawn loss in the run:
 * the less evaluation a player gives away per move, the higher the rating.
 * The mapping is piecewise linear between the anchors below, which are
 * calibrated so ordinary club play lands in ordinary club territory: an
 * average loss near 100 centipawns is roughly a 1600, near 50 close to 1900,
 * and a near-perfect game (under 10) above 2400. No platform publishes this
 * exact table; it is a stated heuristic (see `docs/accuracy.md`), useful for
 * comparing a player's own games under one model, not a claim about their
 * official rating.
 *
 * A colour needs a minimum number of moves before the estimate means
 * anything: eight moves can be one tactic. Below that the rating is null
 * and the UI says so.
 */

export const MIN_RATING_MOVES = 8;

const RATING_FLOOR = 400;
const RATING_CEILING = 2900;

/** [average centipawn loss, estimated rating] anchors, ascending by loss. */
export const RATING_ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [0, 2750],
  [10, 2400],
  [25, 2150],
  [50, 1900],
  [100, 1600],
  [150, 1400],
  [250, 1150],
  [400, 900],
  [700, 650],
];

/** Rating for an average centipawn loss, clamped to a sane range. */
export function estimateRatingFromAverageLoss(averageLossCp: number): number {
  const loss = Number.isFinite(averageLossCp)
    ? Math.max(0, averageLossCp)
    : Number.POSITIVE_INFINITY;
  const anchors = RATING_ANCHORS;
  let rating: number;
  if (loss <= anchors[0][0]) {
    rating = anchors[0][1];
  } else if (loss >= anchors[anchors.length - 1][0]) {
    rating = anchors[anchors.length - 1][1];
  } else {
    rating = anchors[anchors.length - 1][1];
    for (let i = 1; i < anchors.length; i++) {
      const [hiLoss, hiRating] = anchors[i];
      const [loLoss, loRating] = anchors[i - 1];
      if (loss <= hiLoss) {
        const share = (loss - loLoss) / (hiLoss - loLoss);
        rating = loRating + share * (hiRating - loRating);
        break;
      }
    }
  }
  return Math.round(Math.min(RATING_CEILING, Math.max(RATING_FLOOR, rating)));
}

/**
 * One colour's rating from its per-move centipawn losses in a run, or null
 * when the sample is too small to estimate from.
 */
export function analysisRating(centipawnLosses: number[]): number | null {
  const losses = centipawnLosses.filter(
    (value) => Number.isFinite(value) && value >= 0,
  );
  if (losses.length < MIN_RATING_MOVES) return null;
  const average = losses.reduce((sum, value) => sum + value, 0) / losses.length;
  return estimateRatingFromAverageLoss(average);
}
