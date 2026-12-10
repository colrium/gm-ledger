import { buildWeeklyReport, type WeeklyGame } from './weekly';

const game = (
  overrides: Partial<WeeklyGame> & { result?: string | null } = {},
): WeeklyGame => ({
  id: 'g1',
  playedAt: new Date('2026-12-08T10:00:00Z'),
  result: 'WIN',
  openingName: 'Italian Game',
  whiteUsername: 'me',
  blackUsername: 'rival',
  whiteRating: 1300,
  blackRating: 1290,
  analysis: { accuracyWhite: 85.5, accuracyBlack: 70 },
  ...overrides,
});

const base = {
  from: new Date('2026-12-04T00:00:00Z'),
  to: new Date('2026-12-10T00:00:00Z'),
  colorOf: (row: WeeklyGame): 'w' | 'b' | null =>
    row.whiteUsername === 'me' ? 'w' : row.blackUsername === 'me' ? 'b' : null,
  puzzlesSolved: [],
  reviewPasses: [],
  bookPasses: [],
  endgameAttempts: [],
  ratings: [],
  streakDays: 0,
};

describe('buildWeeklyReport', () => {
  it('counts results and only the player’s own accuracy', () => {
    const report = buildWeeklyReport({
      ...base,
      games: [
        game(),
        game({ id: 'g2', result: 'LOSS', whiteUsername: 'rival', blackUsername: 'me', analysis: { accuracyWhite: 60, accuracyBlack: 91 } }),
        game({ id: 'g3', result: 'DRAW' }),
      ],
    });
    expect(report).toMatchObject({ games: 3, wins: 1, draws: 1, losses: 1 });
    expect(report.winRate).toBe(50);
    expect(report.averageAccuracy).toBeCloseTo(87.3);
    expect(report.bestGame?.id).toBe('g2');
  });

  it('sums training rows and the rating movement', () => {
    const report = buildWeeklyReport({
      ...base,
      games: [game()],
      puzzlesSolved: [{ at: base.to, count: 1 }, { at: base.to, count: 1 }],
      reviewPasses: [{ at: base.to, count: 1 }],
      ratings: [
        { date: '2026-12-04', rating: 1280 },
        { date: '2026-12-09', rating: 1310 },
      ],
      streakDays: 4,
    });
    expect(report.puzzlesSolved).toBe(2);
    expect(report.reviewPasses).toBe(1);
    expect(report.ratingDelta).toBe(30);
    expect(report.streakDays).toBe(4);
    expect(report.highlights).toContain('+30 rating');
  });

  it('does not invent accuracy or a rating when nothing was measured', () => {
    const report = buildWeeklyReport({ ...base, games: [] });
    expect(report.games).toBe(0);
    expect(report.winRate).toBeNull();
    expect(report.averageAccuracy).toBeNull();
    expect(report.ratingDelta).toBeNull();
    expect(report.bestGame).toBeNull();
    expect(report.highlights).toEqual([]);
  });
});
