import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PuzzlesService } from './puzzles.service';
import { replaySolution } from './puzzle-solution';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const LINE = 'e2e4 e7e5 g1f3 g8f6';

function puzzle(overrides: Record<string, unknown> = {}) {
  return {
    id: 'p1',
    fen: START,
    moves: LINE,
    rating: 1500,
    themes: ['fork'],
    gameUrl: null,
    openingTags: [],
    ...overrides,
  };
}

function makeService() {
  const prisma = {
    puzzle: { findMany: jest.fn(), findUnique: jest.fn() },
    puzzleAttempt: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
    },
    user: { findUnique: jest.fn(), update: jest.fn() },
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const service = new PuzzlesService(prisma as any);
  return { service, prisma };
}

describe('PuzzlesService', () => {
  describe('next', () => {
    it('skips solved puzzles, filters by theme/rating, and hides the solution', async () => {
      const { service, prisma } = makeService();
      prisma.puzzleAttempt.findMany.mockResolvedValue([{ puzzleId: 'solved-1' }]);
      prisma.puzzle.findMany.mockResolvedValue([
        puzzle(),
        puzzle({ id: 'p2' }),
      ]);
      prisma.puzzleAttempt.count.mockResolvedValue(0);

      const next = await service.next('user-1', {
        theme: 'fork',
        minRating: 1000,
        maxRating: 1800,
      });

      expect(prisma.puzzle.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: { notIn: ['solved-1'] },
            rating: { gte: 1000, lte: 1800 },
            themes: { has: 'fork' },
          },
          take: 20,
        }),
      );
      expect(next.id).toBe('p1');
      expect(next.fen).toBe(replaySolution(START, LINE).startFen);
      expect(next.playerColor).toBe('b');
      expect(next).not.toHaveProperty('moves');
      expect(next).not.toHaveProperty('solution');
    });

    it('rotates among candidates as attempts accumulate', async () => {
      const { service, prisma } = makeService();
      prisma.puzzleAttempt.findMany.mockResolvedValue([]);
      prisma.puzzle.findMany.mockResolvedValue([puzzle(), puzzle({ id: 'p2' })]);
      prisma.puzzleAttempt.count.mockResolvedValue(1);

      const next = await service.next('user-1', {});

      expect(next.id).toBe('p2');
    });

    it('404s when nothing matches instead of inventing a puzzle', async () => {
      const { service, prisma } = makeService();
      prisma.puzzleAttempt.findMany.mockResolvedValue([]);
      prisma.puzzle.findMany.mockResolvedValue([]);

      await expect(service.next('user-1', { theme: 'fork' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('attempt', () => {
    it('accepts a correct move without persisting progress', async () => {
      const { service, prisma } = makeService();
      prisma.puzzle.findUnique.mockResolvedValue(puzzle());
      prisma.puzzleAttempt.count.mockResolvedValue(0);

      const result = await service.attempt('user-1', 'p1', {
        fen: replaySolution(START, LINE).startFen,
        move: 'e7e5',
      });

      expect(result).toEqual({
        correct: true,
        reply: expect.objectContaining({ san: 'Nf3' }),
        solved: false,
        retries: 0,
      });
      expect(prisma.puzzleAttempt.create).not.toHaveBeenCalled();
    });

    it('records a wrong move and counts the retry', async () => {
      const { service, prisma } = makeService();
      prisma.puzzle.findUnique.mockResolvedValue(puzzle());
      prisma.puzzleAttempt.count.mockResolvedValue(2);

      const result = await service.attempt('user-1', 'p1', {
        fen: replaySolution(START, LINE).startFen,
        move: 'e7e6',
        durationMs: 4200,
      });

      expect(result).toMatchObject({ correct: false, solved: false, retries: 3 });
      expect(prisma.puzzleAttempt.create).toHaveBeenCalledWith({
        data: {
          userId: 'user-1',
          puzzleId: 'p1',
          solved: false,
          retries: 3,
          durationMs: 4200,
        },
      });
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('persists the solve, returns the SAN line and moves the rating', async () => {
      const { service, prisma } = makeService();
      prisma.puzzle.findUnique.mockResolvedValue(puzzle({ rating: 1200 }));
      prisma.puzzleAttempt.findFirst.mockResolvedValue(null);
      prisma.puzzleAttempt.count.mockResolvedValue(1);
      prisma.user.findUnique.mockResolvedValue({ puzzleRating: 1200 });

      const solution = replaySolution(START, LINE);
      const result = await service.attempt('user-1', 'p1', {
        fen: solution.steps[2]!.fen,
        move: 'g8f6',
      });

      expect(result.solved).toBe(true);
      expect(result.retries).toBe(1);
      expect(result.solution?.map((s) => s.san)).toEqual([
        'e4',
        'e5',
        'Nf3',
        'Nf6',
      ]);
      expect(prisma.puzzleAttempt.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ solved: true, retries: 1 }),
      });
      // Equal ratings: 0.5 expected score → +16.
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { puzzleRating: 1216 },
      });
    });

    it('does not move the rating when the puzzle was already solved', async () => {
      const { service, prisma } = makeService();
      prisma.puzzle.findUnique.mockResolvedValue(puzzle());
      prisma.puzzleAttempt.findFirst.mockResolvedValue({ id: 'earlier-solve' });
      prisma.puzzleAttempt.count.mockResolvedValue(0);

      const solution = replaySolution(START, LINE);
      const result = await service.attempt('user-1', 'p1', {
        fen: solution.steps[2]!.fen,
        move: 'g8f6',
      });

      expect(result.solved).toBe(true);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('400s a position that is not part of the puzzle', async () => {
      const { service, prisma } = makeService();
      prisma.puzzle.findUnique.mockResolvedValue(puzzle());

      await expect(
        service.attempt('user-1', 'p1', { fen: START, move: 'e2e4' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('404s an unknown puzzle', async () => {
      const { service, prisma } = makeService();
      prisma.puzzle.findUnique.mockResolvedValue(null);

      await expect(
        service.attempt('user-1', 'nope', { fen: START, move: 'e2e4' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('stats', () => {
    it('counts solved puzzles, streak, accuracy and per-theme progress', async () => {
      const { service, prisma } = makeService();
      prisma.user.findUnique.mockResolvedValue({ puzzleRating: 1340 });
      prisma.puzzleAttempt.findMany.mockResolvedValue([
        { puzzleId: 'a', solved: true },
        { puzzleId: 'b', solved: true },
        { puzzleId: 'c', solved: false },
      ]);
      prisma.puzzle.findMany.mockResolvedValue([
        { id: 'a', themes: ['fork'] },
        { id: 'b', themes: ['fork', 'pin'] },
        { id: 'c', themes: ['pin'] },
      ]);

      const stats = await service.stats('user-1');

      expect(stats.rating).toBe(1340);
      expect(stats.solved).toBe(2);
      expect(stats.attempts).toBe(3);
      expect(stats.accuracy).toBeCloseTo(2 / 3);
      expect(stats.streak).toBe(2);
      expect(stats.bestStreak).toBe(2);
      expect(stats.themes).toEqual(
        expect.arrayContaining([
          { theme: 'fork', attempted: 2, solved: 2, accuracy: 1 },
          { theme: 'pin', attempted: 2, solved: 1, accuracy: 0.5 },
        ]),
      );
    });

    it('reports theme progress for attempts that were never solved', async () => {
      const { service, prisma } = makeService();
      prisma.user.findUnique.mockResolvedValue({ puzzleRating: 1200 });
      prisma.puzzleAttempt.findMany.mockResolvedValue([
        { puzzleId: 'c', solved: false },
        { puzzleId: 'c', solved: false },
      ]);
      prisma.puzzle.findMany.mockResolvedValue([{ id: 'c', themes: ['pin'] }]);

      const stats = await service.stats('user-1');

      expect(stats.themes).toEqual([
        { theme: 'pin', attempted: 1, solved: 0, accuracy: 0 },
      ]);
    });

    it('starts a new user at 1200 with no attempts', async () => {
      const { service, prisma } = makeService();
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.puzzleAttempt.findMany.mockResolvedValue([]);

      const stats = await service.stats('user-1');

      expect(stats).toMatchObject({
        rating: 1200,
        solved: 0,
        attempts: 0,
        accuracy: 0,
        streak: 0,
        bestStreak: 0,
        themes: [],
      });
    });
  });
});
