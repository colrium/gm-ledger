import { buildScoutingReport, firstPlies, type ScoutingGame } from './scouting';

const pgn = (moves: string) =>
  `[Event "Test"]\n[Site "?"]\n[White "rival"]\n[Black "me"]\n[Result "*"]\n\n${moves}`;

const game = (overrides: Partial<ScoutingGame> = {}): ScoutingGame => ({
  id: 'g1',
  pgn: pgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6'),
  result: 'WIN',
  openingName: 'Ruy Lopez',
  whiteUsername: 'rival',
  blackUsername: 'me',
  whiteRating: 1400,
  blackRating: 1350,
  playedAt: '2026-12-01T10:00:00Z',
  platform: 'CHESS_COM',
  ...overrides,
});

describe('scouting', () => {
  it('replays the movetext with chess.js', () => {
    expect(firstPlies(pgn('1. e4 e5 2. Nf3'))).toEqual(['e4', 'e5', 'Nf3']);
    expect(firstPlies('not a pgn')).toEqual([]);
  });

  it('builds a repertoire per colour with measured win rates', () => {
    const report = buildScoutingReport(
      'rival',
      [
        game(),
        game({ id: 'g2', result: 'LOSS' }),
        game({
          id: 'g3',
          result: 'WIN',
          pgn: pgn('1. d4 d5 2. c4 e6'),
          openingName: 'Queen’s Gambit',
          whiteUsername: 'me',
          blackUsername: 'rival',
          whiteRating: 1350,
          blackRating: 1410,
        }),
      ],
      'CHESS_COM',
    );
    expect(report.games).toBe(3);
    expect(report.colors).toEqual([
      { color: 'w', games: 2 },
      { color: 'b', games: 1 },
    ]);
    const ruy = report.repertoire.find((row) => row.name === 'Ruy Lopez');
    expect(ruy).toMatchObject({ color: 'w', games: 2, wins: 1, losses: 1, winRate: 50 });
    expect(report.prep[0]).toMatchObject({ color: 'w', opening: 'Ruy Lopez' });
    expect(report.prep[0].sans[0]).toBe('e4');
  });

  it('keeps one-game lines out of strengths and weaknesses', () => {
    const report = buildScoutingReport('rival', [game()], 'LICHESS');
    expect(report.strengths).toEqual([]);
    expect(report.weaknesses).toEqual([]);
    expect(report.notes).toContain('1 as White');
    expect(report.notes).toContain('average rating 1400');
  });
});
