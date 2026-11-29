import { SuggestionsService } from './suggestions.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { PatternsService, PatternReport } from './patterns.service';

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
  const svc = new SuggestionsService(
    {} as PrismaService,
    {} as PatternsService,
  );
  return svc.buildRules(report);
}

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
      openings: [
        { name: 'Sicilian', games: 5, wins: 3, draws: 0, losses: 2, winRate: 60, avgAccuracy: 60 },
      ],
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
