import { buildWeaknesses } from './weaknesses';
import type { PatternReport } from './patterns.service';

const base: PatternReport = {
  gamesAnalyzed: 10,
  accuracy: { games: 10, average: 84 },
  blunderSquares: [],
  phaseProfile: [
    {
      phase: 'opening',
      moves: 40,
      avgCentipawnLoss: 20,
      blunderRate: 1,
      sampleGameIds: ['g1'],
    },
    {
      phase: 'middlegame',
      moves: 60,
      avgCentipawnLoss: 30,
      blunderRate: 2,
      sampleGameIds: ['g2'],
    },
    {
      phase: 'endgame',
      moves: 20,
      avgCentipawnLoss: 25,
      blunderRate: 1,
      sampleGameIds: ['g3'],
    },
  ],
  openings: [],
  timeTrouble: {
    games: 10,
    lossesOnTime: 0,
    shareOfLosses: 0,
    sampleGameIds: [],
  },
};

describe('buildWeaknesses', () => {
  it('returns nothing before any game is analyzed', () => {
    expect(buildWeaknesses({ ...base, gamesAnalyzed: 0 })).toEqual([]);
  });

  it('returns nothing for a clean archive with no repeated habit', () => {
    expect(buildWeaknesses(base)).toEqual([]);
  });

  it('ranks a clock problem above a weak phase and keeps its evidence', () => {
    const out = buildWeaknesses({
      ...base,
      timeTrouble: {
        games: 40,
        lossesOnTime: 6,
        shareOfLosses: 60,
        sampleGameIds: ['g7', 'g8'],
      },
      phaseProfile: base.phaseProfile.map((p) =>
        p.phase === 'endgame'
          ? { ...p, avgCentipawnLoss: 110, moves: 30 }
          : p,
      ),
    });

    expect(out.map((w) => w.id)).toEqual(['time-trouble', 'phase:endgame']);
    expect(out[0].severity).toBe('high');
    expect(out[0].evidence.lossesOnTime).toBe(6);
    expect(out[0].evidence.sampleGameIds).toEqual(['g7', 'g8']);
    // Tailored coaching, not just a label.
    expect(out[0].coaching.why).toContain('clock');
    expect(out[0].coaching.practice.length).toBeGreaterThan(20);
    expect(out[1].coaching.drillTheme).toBe('endgame');
  });

  it('ignores a clock problem that is not concentrated in losses', () => {
    const out = buildWeaknesses({
      ...base,
      timeTrouble: {
        games: 40,
        lossesOnTime: 2,
        shareOfLosses: 10,
        sampleGameIds: ['g7'],
      },
    });
    expect(out).toEqual([]);
  });

  it('flags a repeated blunder square with a hanging-piece drill', () => {
    const [weakness] = buildWeaknesses({
      ...base,
      blunderSquares: [{ square: 'f7', count: 5, sampleGameIds: ['g4', 'g5'] }],
    });

    expect(weakness.id).toBe('square:f7');
    expect(weakness.severity).toBe('high');
    expect(weakness.evidence.sampleGameIds).toEqual(['g4', 'g5']);
    expect(weakness.coaching.drillTheme).toBe('hangingPiece');
  });

  it('flags a weak opening only after three games below 40%', () => {
    const opening = {
      name: 'Sicilian Defence',
      games: 3,
      wins: 0,
      draws: 0,
      losses: 3,
      winRate: 0,
      avgAccuracy: 70,
      sampleGameIds: ['g9'],
    };
    const [weakness] = buildWeaknesses({
      ...base,
      openings: [opening],
    });
    expect(weakness.id).toBe('opening:Sicilian Defence');
    expect(weakness.coaching.drillTheme).toBe('opening');

    expect(
      buildWeaknesses({
        ...base,
        openings: [{ ...opening, games: 2 }],
      }),
    ).toEqual([]);
  });

  it('flags low accuracy with a one-move drill', () => {
    const [weakness] = buildWeaknesses({
      ...base,
      accuracy: { games: 6, average: 61 },
    });
    expect(weakness.id).toBe('accuracy:average');
    expect(weakness.severity).toBe('high');
    expect(weakness.coaching.drillTheme).toBe('oneMove');
  });
});
