import { bestMoveSan, pvSan, reviewHint } from './review-hint';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('reviewHint', () => {
  it('names the piece and its source square at level 1', () => {
    const hint = reviewHint(START, 'g1f3', 1);
    expect(hint).toMatchObject({ level: 1, square: 'g1' });
    expect(hint.text).toContain('knight');
    expect(hint.text).toContain('g1');
  });

  it('names the destination at level 2', () => {
    const hint = reviewHint(START, 'g1f3', 2);
    expect(hint).toMatchObject({ level: 2, square: 'f3' });
    expect(hint.text).toContain('f3');
    expect(hint.text).not.toContain('g1f3');
  });

  it('says so, without a square, when the stored move is illegal', () => {
    const hint = reviewHint(START, 'g1f6', 1);
    expect(hint.square).toBeNull();
    expect(hint.text).toContain('cannot be replayed');
  });
});

describe('pvSan', () => {
  it('replays the principal variation to SAN', () => {
    expect(pvSan(START, 'g1f3 g8f6')).toEqual(['Nf3', 'Nf6']);
  });

  it('stops at the first move that is not legal in sequence', () => {
    expect(pvSan(START, 'g1f3 e2e4')).toEqual(['Nf3']);
  });

  it('returns nothing for a card with no stored line', () => {
    expect(pvSan(START, null)).toEqual([]);
  });
});

describe('bestMoveSan', () => {
  it('returns the SAN of the stored move', () => {
    expect(bestMoveSan(START, 'e2e4')).toBe('e4');
    expect(bestMoveSan(START, 'nonsense')).toBeNull();
  });
});
