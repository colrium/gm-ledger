import {
  aggregateRepertoire,
  sanOf,
  sanToUci,
  userColor,
  type RepertoireGame,
  type RepertoireMove,
} from './repertoire';
import { positionKey } from '../common/position-key';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const PGN_E4 =
  '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6';
const PGN_D4 = '1. d4 d5 2. Nf3 Nf6';
const USERNAMES = new Set(['anna']);

function move(overrides: Partial<RepertoireMove> = {}): RepertoireMove {
  return {
    ply: 0,
    san: 'e4',
    fenBefore: START,
    bestMove: 'd2d4',
    playedUci: 'e2e4',
    centipawnLoss: 120,
    classification: 'MISTAKE',
    evalAfter: 0.2,
    ...overrides,
  };
}

function game(
  id: string,
  result: string,
  moves: RepertoireMove[],
  pgn = PGN_E4,
  overrides: Partial<RepertoireGame> = {},
): RepertoireGame {
  return {
    id,
    pgn,
    result,
    whiteUsername: 'anna',
    blackUsername: 'bob',
    moves,
    ...overrides,
  };
}

const evalAt12 = (value: number) =>
  move({ ply: 12, san: 'Bb3', centipawnLoss: 0, bestMove: null, evalAfter: value });

describe('userColor', () => {
  it('matches any linked username, case-insensitively', () => {
    expect(
      userColor({ whiteUsername: 'Anna', blackUsername: 'bob' }, USERNAMES),
    ).toBe('w');
    expect(
      userColor({ whiteUsername: 'bob', blackUsername: 'ANNA' }, USERNAMES),
    ).toBe('b');
  });

  it('returns null for a game the account did not play', () => {
    expect(
      userColor({ whiteUsername: 'bob', blackUsername: 'carl' }, USERNAMES),
    ).toBeNull();
  });
});

describe('sanToUci / sanOf', () => {
  it('round-trips a legal move', () => {
    expect(sanToUci(START, 'd4')).toBe('d2d4');
    expect(sanOf(START, 'd2d4')).toBe('d4');
  });

  it('returns null for an illegal move', () => {
    expect(sanToUci(START, 'Ke2')).toBeNull();
    expect(sanOf(START, 'd2d5')).toBeNull();
  });
});

describe('aggregateRepertoire', () => {
  it('aggregates nodes by position with games, record and eval at ply 12', () => {
    const report = aggregateRepertoire(
      [
        game('g1', 'WIN', [move(), evalAt12(1.2)]),
        game('g2', 'LOSS', [move(), evalAt12(0.8)]),
        game('g3', 'LOSS', [move(), evalAt12(1.0)]),
      ],
      USERNAMES,
    );

    expect(report.games).toBe(3);
    expect(report.analyzed).toBe(3);
    const start = report.nodes.find(
      (node) => node.color === 'w' && node.fen === START,
    );
    expect(start).toMatchObject({
      games: 3,
      wins: 1,
      losses: 2,
      winRate: 33.3,
      avgEvalAtPly12: 1,
      san: 'e4',
    });
  });

  it('keeps the first costly deviation of each game, three repeats or more', () => {
    const later = move({
      ply: 2,
      san: 'Nf3',
      fenBefore: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
      centipawnLoss: 300,
      bestMove: 'g1f3',
    });

    const report = aggregateRepertoire(
      [
        game('g1', 'WIN', [move(), later]),
        game('g2', 'LOSS', [move()]),
        game('g3', 'LOSS', [move()]),
      ],
      USERNAMES,
    );

    expect(report.deviations).toHaveLength(1);
    expect(report.deviations[0]).toMatchObject({
      color: 'w',
      fen: START,
      playedSan: 'e4',
      games: 3,
      avgCentipawnLoss: 120,
      replacement: 'd2d4',
      replacementSan: 'd4',
      source: 'engine',
    });
  });

  it('drops a deviation that repeats fewer than three times', () => {
    const report = aggregateRepertoire(
      [game('g1', 'WIN', [move()]), game('g2', 'LOSS', [move()])],
      USERNAMES,
    );
    expect(report.deviations).toHaveLength(0);
  });

  it('falls back to the best-scoring own move when the engine has none', () => {
    const noEngine = move({ bestMove: null });
    const report = aggregateRepertoire(
      [
        game('g1', 'WIN', [noEngine]),
        game('g2', 'LOSS', [noEngine]),
        game('g3', 'LOSS', [noEngine]),
        game('g4', 'WIN', [], PGN_D4),
      ],
      USERNAMES,
    );

    expect(report.deviations[0]).toMatchObject({
      playedSan: 'e4',
      replacement: 'd2d4',
      replacementSan: 'd4',
      source: 'best-scoring',
    });
  });

  it('counts games without analysis but cannot call them deviations', () => {
    const report = aggregateRepertoire(
      [game('g1', 'WIN', []), game('g2', 'LOSS', []), game('g3', 'LOSS', [])],
      USERNAMES,
    );
    expect(report.games).toBe(3);
    expect(report.analyzed).toBe(0);
    expect(report.deviations).toHaveLength(0);
    expect(report.nodes[0]).toMatchObject({ games: 3, avgEvalAtPly12: null });
  });

  it('ignores a game the linked account did not play', () => {
    const report = aggregateRepertoire(
      [
        game('g1', 'WIN', [move()], PGN_E4, {
          whiteUsername: 'bob',
          blackUsername: 'carl',
        }),
      ],
      USERNAMES,
    );
    expect(report.games).toBe(0);
    expect(report.deviations).toHaveLength(0);
  });

  it('takes node positions from the replayed PGN, not from analysis rows', () => {
    const report = aggregateRepertoire(
      [game('g1', 'WIN', [move({ fenBefore: 'not-a-real-fen' })])],
      USERNAMES,
    );
    const start = report.nodes.find((node) => node.fen === START);
    expect(start?.games).toBe(1);
    // The stored game is the source of positions; the analysis row is only
    // trusted for the move it scored.
    expect(positionKey(START)).toContain(' w ');
  });
});
