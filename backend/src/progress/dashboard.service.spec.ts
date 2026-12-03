import { DashboardService } from './dashboard.service';
import type { CoachingService } from './coaching.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { PatternReport } from './patterns.service';
import type { Weakness } from './weaknesses';

const patterns = {
  gamesAnalyzed: 0,
  accuracy: { games: 0, average: null },
  blunderSquares: [],
  phaseProfile: [
    {
      phase: 'opening',
      moves: 20,
      avgCentipawnLoss: 18.2,
      blunderRate: 0,
      accuracy: 92.4,
      sampleGameIds: [],
    },
    {
      phase: 'middlegame',
      moves: 30,
      avgCentipawnLoss: 34.5,
      blunderRate: 3.3,
      accuracy: 84.1,
      sampleGameIds: [],
    },
    {
      phase: 'endgame',
      moves: 10,
      avgCentipawnLoss: 61,
      blunderRate: 10,
      accuracy: 71.2,
      sampleGameIds: [],
    },
  ],
  openings: [],
  timeTrouble: {
    games: 4,
    lossesOnTime: 2,
    shareOfLosses: 40,
    sampleGameIds: [],
  },
} as unknown as PatternReport;

const weakness: Weakness = {
  id: 'phase:endgame',
  kind: 'phase',
  title: 'Endgames are costing you',
  detail: '61cp average loss in the endgame across 10 moves.',
  severity: 'high',
  evidence: { moves: 10, sampleGameIds: [] },
  coaching: {
    why: 'Decisions get worse when the board empties.',
    practice: 'Train endgames for 15 minutes.',
    drillTheme: 'endgame',
  },
};

function makePrisma(overrides: Record<string, unknown> = {}) {
  return {
    user: {
      findUnique: jest.fn().mockResolvedValue({
        timezone: 'UTC',
        puzzleRating: 1232,
      }),
    },
    platformAccount: {
      findMany: jest.fn().mockResolvedValue([{ username: 'me' }]),
    },
    game: { findMany: jest.fn().mockResolvedValue([]) },
    puzzleSolveSession: { findMany: jest.fn().mockResolvedValue([]) },
    reviewCard: { count: jest.fn().mockResolvedValue(0) },
    ...overrides,
  } as unknown as PrismaService;
}

function makeCoaching(weaknesses: Weakness[] = []) {
  return {
    report: jest.fn().mockResolvedValue({
      patterns,
      weaknesses,
      suggestions: [],
    }),
  } as unknown as CoachingService;
}

describe('DashboardService', () => {
  it('returns empty rows and one next step for an empty archive', async () => {
    const prisma = makePrisma();
    const service = new DashboardService(prisma, makeCoaching());

    const report = await service.report('user-1');

    expect(report.games).toBe(0);
    expect(report.ratingByTimeClass).toEqual([]);
    expect(report.hours).toHaveLength(24);
    expect(report.bestHour).toBeNull();
    expect(report.puzzle).toEqual({ rating: 1232, solved: 0, trend: [] });
    expect(report.plan.items).toEqual([
      {
        kind: 'analyze',
        title: 'Analyse a recent game',
        detail:
          'One completed analysis fills the accuracy, swing and review panels.',
        href: '/library',
      },
    ]);
  });

  it('builds today plan from due reviews and the top weakness', async () => {
    const prisma = makePrisma({
      reviewCard: { count: jest.fn().mockResolvedValue(3) },
    });
    const service = new DashboardService(prisma, makeCoaching([weakness]));

    const report = await service.report('user-1');

    expect(report.plan.reviewDue).toBe(3);
    expect(report.plan.items).toEqual([
      {
        kind: 'review',
        title: '3 review cards due',
        detail: 'Positions from your own games, scheduled by the review queue.',
        href: '/review',
      },
      {
        kind: 'focus',
        title: 'Endgames are costing you',
        detail: 'Train endgames for 15 minutes.',
        href: '/puzzles?theme=endgame',
      },
    ]);
    expect(report.accuracyByPhase[2]).toMatchObject({
      phase: 'endgame',
      accuracy: 71.2,
      avgCentipawnLoss: 61,
    });
    expect(report.clock).toMatchObject({
      lossesOnTime: 2,
      shareOfLosses: 40,
      gamesWithClock: 0,
    });
  });

  it('caches one report per user until it is invalidated', async () => {
    const prisma = makePrisma();
    const service = new DashboardService(prisma, makeCoaching());

    await service.report('user-1');
    await service.report('user-1');
    expect(prisma.user.findUnique).toHaveBeenCalledTimes(1);

    service.invalidate('user-1');
    await service.report('user-1');
    expect(prisma.user.findUnique).toHaveBeenCalledTimes(2);
  });
});
