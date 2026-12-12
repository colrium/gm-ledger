import {
  MIN_RATING_MOVES,
  analysisRating,
  estimateRatingFromAverageLoss,
} from './analysis-rating';

describe('estimateRatingFromAverageLoss', () => {
  it('hits every anchor', () => {
    expect(estimateRatingFromAverageLoss(0)).toBe(2750);
    expect(estimateRatingFromAverageLoss(10)).toBe(2400);
    expect(estimateRatingFromAverageLoss(50)).toBe(1900);
    expect(estimateRatingFromAverageLoss(100)).toBe(1600);
    expect(estimateRatingFromAverageLoss(700)).toBe(650);
  });

  it('interpolates between anchors', () => {
    // Halfway between 10cp/2400 and 25cp/2150.
    expect(estimateRatingFromAverageLoss(17.5)).toBe(2275);
    // Halfway between 100cp/1600 and 150cp/1400.
    expect(estimateRatingFromAverageLoss(125)).toBe(1500);
  });

  it('clamps beyond the table instead of extrapolating', () => {
    expect(estimateRatingFromAverageLoss(5000)).toBe(650);
    expect(estimateRatingFromAverageLoss(-10)).toBe(2750);
  });

  it('is monotonic non-increasing as the loss grows', () => {
    let previous = Number.POSITIVE_INFINITY;
    for (let loss = 0; loss <= 700; loss += 25) {
      const rating = estimateRatingFromAverageLoss(loss);
      expect(rating).toBeLessThanOrEqual(previous);
      previous = rating;
    }
  });
});

describe('analysisRating', () => {
  it('returns null below the minimum sample', () => {
    const losses = Array(MIN_RATING_MOVES - 1).fill(20);
    expect(analysisRating(losses)).toBeNull();
    expect(analysisRating([])).toBeNull();
  });

  it('averages the losses of one colour', () => {
    const losses = [...Array(4).fill(0), ...Array(4).fill(100)];
    // Average 50 centipawns is the 1900 anchor.
    expect(analysisRating(losses)).toBe(1900);
  });

  it('ignores negative and non-finite entries', () => {
    const losses = [...Array(MIN_RATING_MOVES).fill(10), -50, Number.NaN];
    expect(analysisRating(losses)).toBe(2400);
  });
});
