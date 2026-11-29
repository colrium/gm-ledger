import { SuggestionsService } from './suggestions.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { PatternReport } from './patterns.service';
import { buildWeaknesses } from './weaknesses';

const base: PatternReport = {
  gamesAnalyzed: 10,
  blunderSquares: [],
  phaseProfile: [
    { phase: 'opening', moves: 40, avgCentipawnLoss: 20, blunderRate: 1 },
    { phase: 'middlegame', moves: 60, avgCentipawnLoss: 30, blunderRate: 2 },
    { phase: 'endgame', moves: 20, avgCentipawnLoss: 25, blunderRate: 1 },
  ],
  openings: [],
};

function suggest(report: PatternReport) {
  const svc = new SuggestionsService({} as PrismaService);
  return svc.buildRules(report);
}

describe('SuggestionsService.seedGoals', () => {
  function make() {
    const prisma = {
      coachingGoal: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({}),
      },
    };
    return {
      svc: new SuggestionsService(prisma as unknown as PrismaService),
      prisma,
    };
  }

  it('records the suggestion id in target so the UI shows it adopted', async () => {
    const { svc, prisma } = make();

    const seeded = await svc.seedGoals('user_1', [
      {
        id: 'phase:endgame',
        title: 'Tighten up your endgame play',
        detail: 'Losing 90cp.',
        priority: 1,
        kind: 'phase',
      },
    ]);

    expect(seeded).toBe(1);
    expect(prisma.coachingGoal.create).toHaveBeenCalledWith({
      data: {
        userId: 'user_1',
        title: 'Tighten up your endgame play',
        description: 'Losing 90cp.',
        target: 'phase:endgame',
      },
    });
  });

  it('skips info suggestions and titles that are already active', async () => {
    const { svc, prisma } = make();
    prisma.coachingGoal.findFirst.mockResolvedValue({ id: 'existing' });

    const seeded = await svc.seedGoals('user_1', [
      { id: 'info:first-games', title: 'Sync your games first', detail: 'No data.', priority: 0, kind: 'info' },
      { id: 'square:f7', title: 'Blunders cluster on f7', detail: '3 blunders.', priority: 2, kind: 'blunder-square' },
    ]);

    expect(seeded).toBe(0);
    expect(prisma.coachingGoal.create).not.toHaveBeenCalled();
  });
});

describe('SuggestionsService rules (no DB)', () => {
  it('asks for data when nothing is analyzed', () => {
    const out = suggest({ ...base, gamesAnalyzed: 0 });
    expect(out).toHaveLength(1);
    expect(out[0].kind).toBe('info');
  });

  it('flags the worst phase when losses are high', () => {
    const out = suggest({
      ...base,
      phaseProfile: base.phaseProfile.map((p) =>
        p.phase === 'endgame' ? { ...p, avgCentipawnLoss: 95, moves: 12 } : p,
      ),
    });
    expect(out.some((s) => s.kind === 'phase' && s.title.includes('endgame'))).toBe(true);
    expect(out.find((s) => s.kind === 'phase')?.puzzleTheme).toBe('endgame');
  });

  it('flags clustered blunder squares', () => {
    const out = suggest({
      ...base,
      blunderSquares: [{ square: 'f7', count: 3 }],
    });
    expect(out.some((s) => s.kind === 'blunder-square')).toBe(true);
    expect(out.find((s) => s.kind === 'blunder-square')?.puzzleTheme).toBe('hangingPiece');
  });

  it('flags weak openings with enough games', () => {
    const out = suggest({
      ...base,
      openings: [
        { name: 'Sicilian', games: 5, wins: 1, draws: 0, losses: 4, winRate: 20, avgAccuracy: 80 },
      ],
    });
    expect(out.some((s) => s.kind === 'opening')).toBe(true);
    expect(out.find((s) => s.kind === 'opening')?.puzzleTheme).toBe('opening');
  });

  it('ignores openings with too few games', () => {
    const out = suggest({
      ...base,
      openings: [
        { name: 'Sicilian', games: 2, wins: 0, draws: 0, losses: 2, winRate: 0, avgAccuracy: 80 },
      ],
    });
    expect(out.some((s) => s.kind === 'opening')).toBe(false);
  });

  it('flags low accuracy with a one-move puzzle theme', () => {
    const out = suggest({
      ...base,
      accuracy: { games: 5, average: 60 },
    });
    const accuracy = out.find((s) => s.kind === 'accuracy');
    expect(accuracy?.puzzleTheme).toBe('oneMove');
  });

  it('leaves info suggestions without a puzzle theme', () => {
    const out = suggest(base);
    expect(out[0].puzzleTheme).toBeUndefined();
  });

  it('falls back to a volume suggestion when everything looks fine', () => {
    const out = suggest(base);
    expect(out).toHaveLength(1);
    expect(out[0].kind).toBe('info');
  });
});

/**
 * The Progress page hides a suggestion when a weakness card already has its
 * id, so every actionable suggestion must reuse the weakness id verbatim.
 * Pinned per kind: a new weakness rule that invents its own id would silently
 * duplicate the signal on the page again.
 */
describe('SuggestionsService ids (one signal per weakness)', () => {
  const svc = new SuggestionsService({} as PrismaService);

  const singleKind: Array<[string, PatternReport]> = [
    [
      'time-trouble',
      {
        ...base,
        timeTrouble: {
          games: 40,
          lossesOnTime: 6,
          shareOfLosses: 60,
          sampleGameIds: ['g1'],
        },
      },
    ],
    ['blunder-square', { ...base, blunderSquares: [{ square: 'f7', count: 5 }] }],
    [
      'phase',
      {
        ...base,
        phaseProfile: base.phaseProfile.map((p) =>
          p.phase === 'endgame'
            ? { ...p, avgCentipawnLoss: 110, moves: 30 }
            : p,
        ),
      },
    ],
    [
      'opening',
      {
        ...base,
        openings: [
          {
            name: 'Sicilian Defence',
            games: 3,
            wins: 0,
            draws: 0,
            losses: 3,
            winRate: 0,
            avgAccuracy: 70,
          },
        ],
      },
    ],
    ['accuracy', { ...base, accuracy: { games: 6, average: 61 } }],
  ];

  it.each(singleKind)(
    'reuses the %s weakness id as the suggestion id',
    (kind, report) => {
      const weaknesses = buildWeaknesses(report);
      expect(weaknesses).toHaveLength(1);
      expect(weaknesses[0].kind).toBe(kind);

      const [suggestion] = svc.buildRules(report);
      expect(suggestion.id).toBe(weaknesses[0].id);
      expect(suggestion.weaknessId).toBe(weaknesses[0].id);
    },
  );

  it('keeps the top-three feed aligned with the weakness profile', () => {
    const report: PatternReport = {
      ...base,
      timeTrouble: {
        games: 40,
        lossesOnTime: 6,
        shareOfLosses: 60,
        sampleGameIds: ['g1'],
      },
      blunderSquares: [{ square: 'f7', count: 5 }],
      phaseProfile: base.phaseProfile.map((p) =>
        p.phase === 'endgame'
          ? { ...p, avgCentipawnLoss: 110, moves: 30 }
          : p,
      ),
      openings: [
        {
          name: 'Sicilian Defence',
          games: 3,
          wins: 0,
          draws: 0,
          losses: 3,
          winRate: 0,
          avgAccuracy: 70,
        },
      ],
      accuracy: { games: 6, average: 61 },
    };

    const weaknesses = buildWeaknesses(report);
    expect(weaknesses).toHaveLength(5);

    const feed = svc.buildRules(report);
    expect(feed.map((s) => s.id)).toEqual(
      weaknesses.slice(0, 3).map((w) => w.id),
    );
    for (const suggestion of feed) {
      expect(suggestion.weaknessId).toBe(suggestion.id);
    }
  });
});
