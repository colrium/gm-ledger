import {
  bestHour,
  biggestSwings,
  clockReport,
  clockSamples,
  hourBuckets,
  openingRows,
  parsePgnClocks,
  puzzleRatingTrend,
  ratingByTimeClass,
  type AnalysedGame,
  type DashboardGame,
} from './dashboard';

const usernames = new Set(['me']);

function game(overrides: Partial<DashboardGame> = {}): DashboardGame {
  return {
    playedAt: new Date('2026-12-01T09:00:00Z'),
    timeClass: 'BLITZ',
    result: 'WIN',
    openingName: 'Italian Game',
    whiteUsername: 'me',
    blackUsername: 'rival',
    whiteRating: 1500,
    blackRating: 1490,
    analysis: null,
    ...overrides,
  };
}

const CLOCK_PGN = [
  '[Event "Test"]',
  '[White "me"]',
  '[Black "rival"]',
  '',
  '1. e4 {[%clk 0:04:58]} e5 {[%clk 0:04:57]} 2. Nf3 {[%clk 0:04:55]} Nc6 {[%clk 0:04:50]} 3. Bb5 {[%clk 0:04:40]} 1-0',
].join('\n');

describe('parsePgnClocks', () => {
  it('reads SAN and the clock comment after each move', () => {
    const parsed = parsePgnClocks(CLOCK_PGN);
    expect(parsed.sans).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']);
    expect(parsed.clocks).toEqual([298, 297, 295, 290, 280]);
  });

  it('ignores NAGs, results and comments without a clock', () => {
    const parsed = parsePgnClocks(
      '1. e4 $1 {a note} e5 {[%emt 0:00:02]} 2. Nf3! *',
    );
    expect(parsed.sans).toEqual(['e4', 'e5', 'Nf3']);
    expect(parsed.clocks).toEqual([null, null, null]);
  });

  it('handles a PGN with no tag pairs', () => {
    const parsed = parsePgnClocks('1.e4 {[%clk 0:03:00]} e5');
    expect(parsed.sans).toEqual(['e4', 'e5']);
    expect(parsed.clocks).toEqual([180, null]);
  });
});

describe('clockSamples / clockReport', () => {
  it('measures only the player own moves and their think time', () => {
    const samples = clockSamples(CLOCK_PGN, 'w');
    expect(samples.map((sample) => sample.ply)).toEqual([0, 2, 4]);
    expect(samples.map((sample) => sample.spent)).toEqual([null, 3, 15]);
  });

  it('averages move time and clock left, and reports how many games it saw', () => {
    const report = clockReport(
      [
        { pgn: CLOCK_PGN, whiteUsername: 'me', blackUsername: 'rival' },
        {
          pgn: '1. e4 e5 2. Nf3',
          whiteUsername: 'me',
          blackUsername: 'rival',
        },
      ],
      usernames,
    );
    expect(report.gamesWithClock).toBe(1);
    expect(report.moves).toBe(2);
    expect(report.averageSecondsPerMove).toBe(9);
    expect(report.averageSecondsLeft).toBe(291);
    expect(report.byPhase[0]).toMatchObject({
      phase: 'opening',
      moves: 2,
      averageSecondsPerMove: 9,
    });
  });

  it('drops a malformed negative gap instead of averaging it', () => {
    const samples = clockSamples(
      '1. e4 {[%clk 0:05:00]} e5 {[%clk 0:05:00]} 2. Nf3 {[%clk 0:05:10]}',
      'w',
    );
    expect(samples.map((sample) => sample.spent)).toEqual([null, null]);
  });
});

describe('ratingByTimeClass', () => {
  it('keeps the latest rating, averages ratings and ranks by volume', () => {
    const rows = ratingByTimeClass(
      [
        game({ timeClass: 'BLITZ', whiteRating: 1500, playedAt: new Date('2026-11-01T00:00:00Z') }),
        game({
          timeClass: 'BLITZ',
          whiteRating: 1520,
          result: 'LOSS',
          playedAt: new Date('2026-12-01T00:00:00Z'),
        }),
        game({ timeClass: 'RAPID', whiteRating: 1600, result: 'DRAW' }),
        game({ whiteUsername: 'someone-else', blackUsername: 'rival' }),
      ],
      usernames,
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      timeClass: 'BLITZ',
      games: 2,
      latestRating: 1520,
      averageRating: 1510,
      winRate: 50,
    });
    expect(rows[1]).toMatchObject({
      timeClass: 'RAPID',
      games: 1,
      latestRating: 1600,
      winRate: null,
    });
  });
});

describe('hourBuckets / bestHour', () => {
  it('buckets by local hour and picks the best hour with a sample', () => {
    const games = [
      game({ playedAt: new Date('2026-12-01T09:10:00Z') }),
      game({ playedAt: new Date('2026-12-01T09:20:00Z') }),
      game({ playedAt: new Date('2026-12-01T09:30:00Z') }),
      game({ playedAt: new Date('2026-12-01T09:40:00Z') }),
      game({ playedAt: new Date('2026-12-01T09:50:00Z'), result: 'LOSS' }),
      game({ playedAt: new Date('2026-12-01T21:00:00Z'), result: 'LOSS' }),
    ];
    const hours = hourBuckets(games, usernames, 'UTC');
    expect(hours).toHaveLength(24);
    expect(hours[9]).toMatchObject({ games: 5, wins: 4, losses: 1, winRate: 80 });
    expect(bestHour(hours)).toEqual({ hour: 9, winRate: 80, games: 5 });
  });

  it('reports no best hour below the minimum sample', () => {
    const hours = hourBuckets(
      [game({ result: 'WIN' }), game({ result: 'LOSS' })],
      usernames,
      'UTC',
    );
    expect(bestHour(hours)).toBeNull();
  });
});

describe('openingRows', () => {
  it('uses every stored game, keeps samples and averages accuracy', () => {
    const rows = openingRows(
      [
        game({ id: 'g1', openingName: 'Italian Game' }),
        game({ id: 'g2', openingName: 'Italian Game', result: 'LOSS' }),
        game({ id: 'g3', openingName: 'Sicilian Defence', result: 'DRAW' }),
        game({
          id: 'g4',
          openingName: 'Italian Game',
          analysis: { accuracyWhite: 80, accuracyBlack: 70 },
        }),
      ],
      usernames,
    );
    expect(rows[0]).toMatchObject({
      name: 'Italian Game',
      games: 3,
      wins: 2,
      draws: 0,
      losses: 1,
      winRate: 66.7,
      avgAccuracy: 80,
      sampleGameIds: ['g1', 'g2', 'g4'],
    });
    expect(rows[1]).toMatchObject({
      name: 'Sicilian Defence',
      games: 1,
      winRate: null,
    });
  });
});

describe('puzzleRatingTrend', () => {
  it('replays rated solves, skips repeats and hinted solves, and ends at the stored rating', () => {
    const sessions = [
      {
        puzzleId: 'a',
        completedAt: new Date('2026-11-01T10:00:00Z'),
        hintLevel: 0,
        puzzleRating: 1200,
      },
      {
        puzzleId: 'a',
        completedAt: new Date('2026-11-02T10:00:00Z'),
        hintLevel: 0,
        puzzleRating: 1200,
      },
      {
        puzzleId: 'b',
        completedAt: new Date('2026-11-03T10:00:00Z'),
        hintLevel: 3,
        puzzleRating: 2000,
      },
      {
        puzzleId: 'c',
        completedAt: new Date('2026-11-04T10:00:00Z'),
        hintLevel: 1,
        puzzleRating: 1200,
      },
    ];
    const report = puzzleRatingTrend(sessions, 1232);
    expect(report.solved).toBe(3);
    expect(report.rating).toBe(1232);
    // 1200 -> 1216, then the aligned second rated solve ends on 1232.
    expect(report.trend).toHaveLength(2);
    expect(report.trend[1].rating).toBe(1232);
  });

  it('returns an empty trend for a player with no solved puzzles', () => {
    expect(puzzleRatingTrend([], 1200)).toEqual({
      rating: 1200,
      solved: 0,
      trend: [],
    });
  });
});

describe('biggestSwings', () => {
  it('picks the largest eval change on the player own moves', () => {
    const analysed: AnalysedGame[] = [
      {
        ...game({ whiteUsername: 'me', blackUsername: 'rival' }),
        id: 'g1',
        analysis: {
          accuracyWhite: 82.5,
          accuracyBlack: 70,
          moves: [
            { ply: 0, san: 'e4', evalBefore: 0.2, evalAfter: -0.5, centipawnLoss: 70, classification: 'MISTAKE' },
            { ply: 1, san: 'e5', evalBefore: -0.5, evalAfter: -7.5, centipawnLoss: 700, classification: 'BLUNDER' },
            { ply: 2, san: 'Nf3', evalBefore: -0.5, evalAfter: -0.3, centipawnLoss: 20, classification: 'GOOD' },
          ],
        },
      },
    ];
    const swings = biggestSwings(analysed, usernames);
    expect(swings).toHaveLength(1);
    expect(swings[0]).toMatchObject({
      gameId: 'g1',
      opponent: 'rival',
      swingPawns: 0.7,
      accuracy: 82.5,
      move: { ply: 0, san: 'e4' },
    });
  });

  it('ignores games without analysis and games the player did not play', () => {
    expect(biggestSwings([{ ...game(), id: 'g1', analysis: null }], usernames)).toEqual([]);
    expect(
      biggestSwings(
        [
          {
            ...game({ whiteUsername: 'other', blackUsername: 'rival' }),
            id: 'g2',
            analysis: { accuracyWhite: 50, accuracyBlack: 50, moves: [] },
          },
        ],
        usernames,
      ),
    ).toEqual([]);
  });
});
