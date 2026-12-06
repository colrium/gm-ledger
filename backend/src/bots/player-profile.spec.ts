import {
  DEFAULT_LOSS,
  DEFAULT_RATING,
  ELO_RANGE,
  MAX_LOSS_SAMPLES,
  OPENING_PLIES,
  buildProfile,
  phaseForPly,
  pickCandidate,
  pickOpeningSan,
  pickOpeningSan as pickSan,
  plyFromFen,
  sampleLoss,
  type ProfileSource,
} from './player-profile';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const source = (overrides: Partial<ProfileSource> = {}): ProfileSource => ({
  pgn: '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6',
  playerWhite: true,
  rating: 1500,
  losses: [],
  ...overrides,
});

describe('plyFromFen', () => {
  it('reads the ply from the move counters', () => {
    expect(plyFromFen(START_FEN)).toBe(0);
    expect(
      plyFromFen('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'),
    ).toBe(1);
    expect(
      plyFromFen('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'),
    ).toBe(2);
  });

  it('survives a malformed FEN instead of throwing', () => {
    expect(plyFromFen('nonsense')).toBe(0);
  });
});

describe('phaseForPly', () => {
  it('matches the progress report boundaries', () => {
    expect(phaseForPly(0)).toBe('opening');
    expect(phaseForPly(19)).toBe('opening');
    expect(phaseForPly(20)).toBe('middlegame');
    expect(phaseForPly(59)).toBe('middlegame');
    expect(phaseForPly(60)).toBe('endgame');
  });
});

describe('buildProfile', () => {
  it('counts the player’s own opening moves and ignores the opponent’s', () => {
    const data = buildProfile([source(), source()]);

    expect(data.gamesUsed).toBe(2);
    const start = data.openingTree.find(
      (node) => node.fen === START_FEN && node.san === 'e4',
    );
    expect(start?.count).toBe(2);
    // The opponent's 1...e5 must never appear in the tree.
    expect(data.openingTree.some((node) => node.san === 'e5')).toBe(false);
  });

  it('follows the right colour when the player had black', () => {
    const data = buildProfile([source({ playerWhite: false })]);

    expect(data.openingTree.some((node) => node.san === 'e4')).toBe(false);
    const afterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    expect(data.openingTree.some((node) => node.fen === afterE4 && node.san === 'e5')).toBe(true);
  });

  it('stops adding openers at the ply limit', () => {
    const long = '1. Nf3 Nf6 2. g3 g6 3. Bg2 Bg7 4. O-O O-O 5. d3 d6 6. c4 c5 7. Nc3 Nc6';
    const data = buildProfile([source({ pgn: long })]);
    const plies = data.openingTree.map((node) => plyFromFen(node.fen));
    expect(plies.every((ply) => ply < OPENING_PLIES)).toBe(true);
  });

  it('averages ratings, clamps them and falls back when none are known', () => {
    expect(buildProfile([source({ rating: 1000 })]).rating).toBe(ELO_RANGE.min);
    expect(buildProfile([source({ rating: 4000 })]).rating).toBe(ELO_RANGE.max);
    expect(
      buildProfile([source({ rating: 1600 }), source({ rating: 1400 })]).rating,
    ).toBe(1500);
    expect(buildProfile([source({ rating: null })]).rating).toBe(DEFAULT_RATING);
  });

  it('groups losses by phase, sorted, clamped and bounded', () => {
    const losses = [
      { ply: 4, cp: 30 },
      { ply: 6, cp: -5 },
      { ply: 30, cp: 90 },
      { ply: 70, cp: 150 },
    ];
    const data = buildProfile([source({ losses })]);

    expect(data.lossTable.opening).toEqual([0, 30]);
    expect(data.lossTable.middlegame).toEqual([90]);
    expect(data.lossTable.endgame).toEqual([150]);

    const many = Array.from({ length: MAX_LOSS_SAMPLES + 40 }, (_, cp) => ({ ply: 30, cp }));
    const capped = buildProfile([source({ losses: many })]);
    expect(capped.lossTable.middlegame).toHaveLength(MAX_LOSS_SAMPLES);
  });

  it('skips a PGN chess.js cannot read instead of failing the build', () => {
    const data = buildProfile([source({ pgn: 'not a pgn at all' }), source()]);
    expect(data.gamesUsed).toBe(1);
  });
});

describe('pickOpeningSan', () => {
  const tree = [
    { fen: START_FEN, san: 'e4', count: 3 },
    { fen: START_FEN, san: 'd4', count: 1 },
  ];

  it('returns null for a position the player never had', () => {
    expect(pickSan(tree, 'some-other-fen')).toBeNull();
  });

  it('weights choices by how often the player made them', () => {
    expect(pickOpeningSan(tree, START_FEN, () => 0)).toBe('e4');
    expect(pickOpeningSan(tree, START_FEN, () => 0.9)).toBe('d4');
  });
});

describe('sampleLoss', () => {
  const table = {
    opening: [5, 20, 60],
    middlegame: [],
    endgame: [100],
  };

  it('samples inside the phase range', () => {
    expect(sampleLoss(table, 'opening', () => 0)).toBe(5);
    expect(sampleLoss(table, 'opening', () => 0.99)).toBe(60);
  });

  it('falls back to the phase default when nothing was measured', () => {
    expect(sampleLoss(table, 'middlegame')).toBe(DEFAULT_LOSS.middlegame);
  });
});

describe('pickCandidate', () => {
  it('picks the candidate closest to the sampled target', () => {
    const lines = [
      { cp: 80, move: 'e2e4' },
      { cp: 60, move: 'd2d4' },
      { cp: 10, move: 'g1f3' },
    ];
    expect(pickCandidate(lines, 55)).toBe('d2d4');
    expect(pickCandidate(lines, 0)).toBe('g1f3');
  });

  it('always takes a forced mate', () => {
    expect(
      pickCandidate([{ mate: 2, move: 'd1h5' }, { cp: 500, move: 'a2a3' }], -200),
    ).toBe('d1h5');
  });

  it('falls back to the best move when no line carries a score', () => {
    expect(pickCandidate([{ move: 'e2e4' }], 30)).toBe('e2e4');
    expect(pickCandidate([], 30)).toBeUndefined();
  });
});
