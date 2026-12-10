import { compareGuess, clampScore } from './guess';

describe('guess rules', () => {
  it('accepts a guess that matches the engine', () => {
    const result = compareGuess({ guessCp: 120, bestCp: 120, playedCp: -50 });
    expect(result.better).toBe(true);
    expect(result.verdict).toBe('great');
    expect(result.lossCp).toBe(0);
  });

  it('calls a near-best guess equal when it beats the game move', () => {
    const result = compareGuess({ guessCp: 80, bestCp: 120, playedCp: 10 });
    expect(result.better).toBe(true);
    expect(result.verdict).toBe('equal');
    expect(result.lossCp).toBe(40);
  });

  it('rejects a guess that does not beat the game move by the margin', () => {
    const result = compareGuess({ guessCp: 20, bestCp: 120, playedCp: 10 });
    expect(result.better).toBe(false);
    expect(result.verdict).toBe('behind');
  });

  it('reports an unjudged guess as unknown', () => {
    const result = compareGuess({ guessCp: null, bestCp: 120, playedCp: 10 });
    expect(result.verdict).toBe('unknown');
    expect(result.better).toBe(false);
  });

  it('clamps mate scores', () => {
    expect(clampScore(20, 3)).toBe(2000);
    expect(clampScore(20, -2)).toBe(-2000);
    expect(clampScore(20, null)).toBe(20);
  });
});
