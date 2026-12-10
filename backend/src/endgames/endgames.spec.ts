import { conversionRate, judgeEndgame, qualifies } from './endgames';

describe('endgame rules', () => {
  it('converts a win at the threshold and fails below it', () => {
    expect(judgeEndgame({ kind: 'win', scoreCp: 120 })).toMatchObject({
      converted: true,
      outcome: 'converted',
    });
    expect(judgeEndgame({ kind: 'win', scoreCp: 20 })).toMatchObject({
      converted: false,
      outcome: 'failed',
    });
  });

  it('holds a draw inside the band and fails outside it', () => {
    expect(judgeEndgame({ kind: 'draw', scoreCp: 30 }).outcome).toBe('held');
    expect(judgeEndgame({ kind: 'draw', scoreCp: -60 }).outcome).toBe('held');
    expect(judgeEndgame({ kind: 'draw', scoreCp: -400 }).outcome).toBe('failed');
    expect(judgeEndgame({ kind: 'draw', scoreCp: 400 }).outcome).toBe('failed');
  });

  it('only offers positions that match the goal at the start', () => {
    expect(qualifies('win', 200)).toBe(true);
    expect(qualifies('win', 40)).toBe(false);
    expect(qualifies('draw', 0)).toBe(true);
    expect(qualifies('draw', 300)).toBe(false);
  });

  it('rates conversion per kind', () => {
    const rows = [
      { kind: 'win', result: 'converted' },
      { kind: 'win', result: 'failed' },
      { kind: 'draw', result: 'converted' },
    ];
    expect(conversionRate(rows)).toMatchObject({ attempts: 3, converted: 2 });
    expect(conversionRate(rows, 'win').rate).toBe(50);
    expect(conversionRate(rows, 'draw').rate).toBe(100);
    expect(conversionRate([], 'win').rate).toBeNull();
  });
});
