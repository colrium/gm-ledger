import { CoachingService } from './coaching.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { PatternsService, PatternReport } from './patterns.service';
import type { Suggestion, SuggestionsService } from './suggestions.service';

const report: PatternReport = {
  gamesAnalyzed: 2,
  blunderSquares: [],
  phaseProfile: [],
  openings: [],
};

const suggestions: Suggestion[] = [
  {
    id: 'phase:endgame',
    title: 'Tighten up your endgame play',
    detail: 'Losing 90cp.',
    priority: 1,
    kind: 'phase',
  },
  {
    id: 'info:baseline',
    title: 'Solid baseline',
    detail: 'No dominant weakness.',
    priority: 10,
    kind: 'info',
  },
];

function makeService() {
  const prisma = {
    coachingGoal: {
      count: jest.fn().mockResolvedValue(0),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'goal_1' }),
    },
  };
  const patterns = { report: jest.fn().mockResolvedValue(report) };
  const suggestionsSvc = {
    buildRules: jest.fn().mockImplementation(() => [...suggestions]),
    seedGoals: jest.fn().mockResolvedValue(1),
  };
  const service = new CoachingService(
    prisma as unknown as PrismaService,
    patterns as unknown as PatternsService,
    suggestionsSvc as unknown as SuggestionsService,
  );
  return { service, prisma, patterns, suggestionsSvc };
}

describe('CoachingService.report', () => {
  it('builds the report once and serves repeats from cache', async () => {
    const { service, patterns } = makeService();

    const first = await service.report('user_1');
    const second = await service.report('user_1');

    expect(patterns.report).toHaveBeenCalledTimes(1);
    expect(first).toBe(second);
    expect(first.suggestions.map((s) => s.priority)).toEqual([1, 10]);
    expect(first.weaknesses).toEqual([]);
  });

  it('recomputes after the archive changes', async () => {
    const { service, patterns } = makeService();

    await service.report('user_1');
    service.invalidate('user_1');
    await service.report('user_1');

    expect(patterns.report).toHaveBeenCalledTimes(2);
  });

  it('expires the cached report once the TTL lapses', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000);
    try {
      const { service, patterns } = makeService();

      await service.report('user_1');
      now.mockReturnValue(1_000 + 60_001);
      await service.report('user_1');

      expect(patterns.report).toHaveBeenCalledTimes(2);
    } finally {
      now.mockRestore();
    }
  });

  it('never writes a goal', async () => {
    const { service, prisma } = makeService();

    await service.report('user_1');

    expect(prisma.coachingGoal.create).not.toHaveBeenCalled();
    expect(prisma.coachingGoal.findFirst).not.toHaveBeenCalled();
  });
});

describe('CoachingService.ensureBootstrapGoals', () => {
  it('seeds the top suggestions for a user with no goals', async () => {
    const { service, prisma, suggestionsSvc } = makeService();

    await expect(service.ensureBootstrapGoals('user_1')).resolves.toBe(1);

    expect(prisma.coachingGoal.count).toHaveBeenCalledWith({
      where: { userId: 'user_1', status: 'ACTIVE' },
    });
    expect(suggestionsSvc.seedGoals).toHaveBeenCalledWith(
      'user_1',
      expect.arrayContaining([expect.objectContaining({ kind: 'phase' })]),
    );
  });

  it('skips the report when the user already has an active goal', async () => {
    const { service, prisma, patterns, suggestionsSvc } = makeService();
    prisma.coachingGoal.count.mockResolvedValue(1);

    await expect(service.ensureBootstrapGoals('user_1')).resolves.toBe(0);

    expect(patterns.report).not.toHaveBeenCalled();
    expect(suggestionsSvc.seedGoals).not.toHaveBeenCalled();
  });
});
