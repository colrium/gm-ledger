import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  NotFoundException,
} from '@nestjs/common';
import { PuzzlesService } from './puzzles.service';
import { replaySolution } from './puzzle-solution';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const LINE = 'e2e4 e7e5 g1f3 g8f6';
const STARTED_AT = new Date('2026-01-01T00:00:00.000Z');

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

function session(overrides: Record<string, unknown> = {}) {
  return {
    id: 's1',
    userId: 'user-1',
    puzzleId: 'p1',
    status: 'ACTIVE' as const,
    startedAt: STARTED_AT,
    completedAt: null,
    step: 1,
    wrongMoves: 0,
    hintLevel: 0,
    durationMs: null,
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
    puzzleSolveSession: {
      create: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      groupBy: jest.fn(),
      aggregate: jest.fn(),
    },
    user: { findUnique: jest.fn(), update: jest.fn() },
  };
  prisma.puzzleAttempt.findMany.mockResolvedValue([]);
  prisma.puzzleAttempt.count.mockResolvedValue(0);
  prisma.puzzleSolveSession.findMany.mockResolvedValue([]);
  prisma.puzzleSolveSession.update.mockResolvedValue({});
  prisma.puzzleSolveSession.updateMany.mockResolvedValue({ count: 1 });
  prisma.puzzleAttempt.create.mockResolvedValue({});
  prisma.puzzleAttempt.findFirst.mockResolvedValue(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const service = new PuzzlesService(prisma as any);
  return { service, prisma };
}

const solution = replaySolution(START, LINE);

describe('PuzzlesService', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date(STARTED_AT.getTime() + 5000));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('next', () => {
    it('abandons the previous solve and opens a session for the served puzzle', async () => {
      const { service, prisma } = makeService();
      prisma.puzzleAttempt.findMany.mockResolvedValue([{ puzzleId: 'solved-1' }]);
      prisma.puzzle.findMany
        .mockResolvedValueOnce([puzzle()])
        .mockResolvedValueOnce([puzzle({ id: 'p2' })]);
      prisma.puzzleAttempt.count.mockResolvedValue(0);
      prisma.puzzleSolveSession.findMany.mockResolvedValue([
        { id: 'old', startedAt: new Date(STARTED_AT.getTime() - 1000) },
      ]);
      prisma.puzzleSolveSession.create.mockResolvedValue(session());

      const next = await service.next('user-1', {
        theme: 'fork',
        minRating: 1000,
        maxRating: 1800,
      });

      expect(prisma.puzzleSolveSession.update).toHaveBeenCalledWith({
        where: { id: 'old' },
        data: expect.objectContaining({ status: 'ABANDONED', durationMs: 6000 }),
      });
      expect(prisma.puzzleSolveSession.create).toHaveBeenCalledWith({
        data: { userId: 'user-1', puzzleId: 'p1' },
      });
      // Nearest puzzles on each side of the 1200 default rating.
      expect(prisma.puzzle.findMany).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          where: {
            id: { notIn: ['solved-1'] },
            rating: { gte: 1200, lte: 1800 },
            themes: { has: 'fork' },
          },
          orderBy: [{ rating: 'asc' }, { id: 'asc' }],
        }),
      );
      expect(prisma.puzzle.findMany).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          where: {
            id: { notIn: ['solved-1'] },
            rating: { lt: 1200, gte: 1000, lte: 1800 },
            themes: { has: 'fork' },
          },
          orderBy: [{ rating: 'desc' }, { id: 'asc' }],
        }),
      );
      expect(next.id).toBe('p1');
      expect(next.fen).toBe(solution.startFen);
      expect(next.playerColor).toBe('b');
      expect(next.sessionId).toBe('s1');
      expect(next.session).toEqual({
        sessionId: 's1',
        status: 'ACTIVE',
        elapsedMs: 5000,
        wrongMoves: 0,
        hintsUsed: 0,
      });
      expect(next).not.toHaveProperty('moves');
      expect(next).not.toHaveProperty('solution');
    });

    it('starts near the player rating, not at the lowest puzzle', async () => {
      const { service, prisma } = makeService();
      prisma.user.findUnique.mockResolvedValue({ puzzleRating: 1800 });
      prisma.puzzle.findMany
        .mockResolvedValueOnce([puzzle({ id: 'at-rating', rating: 1800 })])
        .mockResolvedValueOnce([puzzle({ id: 'easy', rating: 1000 })]);
      prisma.puzzleAttempt.count.mockResolvedValue(0);
      prisma.puzzleSolveSession.create.mockResolvedValue(session({ puzzleId: 'at-rating' }));

      const next = await service.next('user-1', {});

      expect(next.id).toBe('at-rating');
      expect(prisma.puzzleSolveSession.create).toHaveBeenCalledWith({
        data: { userId: 'user-1', puzzleId: 'at-rating' },
      });
    });

    it('rotates among candidates as attempts accumulate', async () => {
      const { service, prisma } = makeService();
      prisma.puzzle.findMany
        .mockResolvedValueOnce([puzzle()])
        .mockResolvedValueOnce([puzzle({ id: 'p2' })]);
      prisma.puzzleAttempt.count.mockResolvedValue(1);
      prisma.puzzleSolveSession.create.mockResolvedValue(session({ puzzleId: 'p2' }));

      const next = await service.next('user-1', {});

      expect(next.id).toBe('p2');
    });

    it('404s when nothing matches instead of inventing a puzzle', async () => {
      const { service, prisma } = makeService();
      prisma.puzzle.findMany.mockResolvedValue([]);

      await expect(service.next('user-1', { theme: 'fork' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.puzzleSolveSession.create).not.toHaveBeenCalled();
    });
  });

  describe('attempt', () => {
    it('counts a wrong move and stores the server-measured duration', async () => {
      const { service, prisma } = makeService();
      prisma.puzzleSolveSession.findUnique.mockResolvedValue(
        session({ wrongMoves: 2 }),
      );
      prisma.puzzle.findUnique.mockResolvedValue(puzzle());

      const result = await service.attempt('user-1', 'p1', {
        sessionId: 's1',
        fen: solution.startFen,
        move: 'e7e6',
      });

      expect(result).toMatchObject({ correct: false, solved: false, retries: 3 });
      expect(result.session.wrongMoves).toBe(3);
      expect(prisma.puzzleSolveSession.update).toHaveBeenCalledWith({
        where: { id: 's1' },
        data: { wrongMoves: { increment: 1 } },
      });
      expect(prisma.puzzleAttempt.create).toHaveBeenCalledWith({
        data: {
          userId: 'user-1',
          puzzleId: 'p1',
          solved: false,
          retries: 3,
          durationMs: 5000,
        },
      });
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('does not accept a client-supplied duration: the server measures it', async () => {
      const { service, prisma } = makeService();
      prisma.puzzleSolveSession.findUnique.mockResolvedValue(session());
      prisma.puzzle.findUnique.mockResolvedValue(puzzle());

      // The type no longer has durationMs; a rogue JSON body is ignored by the
      // DTO whitelist, and the stored value comes from startedAt.
      await service.attempt('user-1', 'p1', {
        sessionId: 's1',
        fen: solution.startFen,
        move: 'e7e6',
      });

      expect(prisma.puzzleAttempt.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ durationMs: 5000 }),
      });
    });

    it('accepts a correct move without persisting progress and advances the step', async () => {
      const { service, prisma } = makeService();
      prisma.puzzleSolveSession.findUnique.mockResolvedValue(session());
      prisma.puzzle.findUnique.mockResolvedValue(puzzle());

      const result = await service.attempt('user-1', 'p1', {
        sessionId: 's1',
        fen: solution.startFen,
        move: 'e7e5',
      });

      expect(result).toEqual({
        correct: true,
        reply: expect.objectContaining({ san: 'Nf3' }),
        solved: false,
        retries: 0,
        session: expect.objectContaining({ sessionId: 's1', status: 'ACTIVE' }),
      });
      expect(prisma.puzzleSolveSession.update).toHaveBeenCalledWith({
        where: { id: 's1' },
        data: { step: 3 },
      });
      expect(prisma.puzzleAttempt.create).not.toHaveBeenCalled();
    });

    it('persists the solve once, returns the SAN line and moves the rating', async () => {
      const { service, prisma } = makeService();
      prisma.puzzleSolveSession.findUnique.mockResolvedValue(
        session({ step: 3, wrongMoves: 1 }),
      );
      prisma.puzzle.findUnique.mockResolvedValue(puzzle({ rating: 1200 }));
      prisma.puzzleAttempt.findFirst.mockResolvedValue(null);
      prisma.user.findUnique.mockResolvedValue({ puzzleRating: 1200 });

      const result = await service.attempt('user-1', 'p1', {
        sessionId: 's1',
        fen: solution.steps[2]!.fen,
        move: 'g8f6',
      });

      expect(result.solved).toBe(true);
      expect(result.retries).toBe(1);
      expect(result.durationMs).toBe(5000);
      expect(result.solution?.map((s) => s.san)).toEqual([
        'e4',
        'e5',
        'Nf3',
        'Nf6',
      ]);
      expect(prisma.puzzleSolveSession.updateMany).toHaveBeenCalledWith({
        where: { id: 's1', status: 'ACTIVE' },
        data: {
          status: 'SOLVED',
          completedAt: new Date(STARTED_AT.getTime() + 5000),
          durationMs: 5000,
        },
      });
      expect(prisma.puzzleAttempt.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          solved: true,
          retries: 1,
          durationMs: 5000,
        }),
      });
      // Equal ratings: 0.5 expected score → +16.
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { puzzleRating: 1216 },
      });
    });

    it('does not rate a solve that revealed the destination hint', async () => {
      const { service, prisma } = makeService();
      prisma.puzzleSolveSession.findUnique.mockResolvedValue(
        session({ step: 3, hintLevel: 3 }),
      );
      prisma.puzzle.findUnique.mockResolvedValue(puzzle());
      prisma.puzzleAttempt.findFirst.mockResolvedValue(null);

      const result = await service.attempt('user-1', 'p1', {
        sessionId: 's1',
        fen: solution.steps[2]!.fen,
        move: 'g8f6',
      });

      expect(result.solved).toBe(true);
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(prisma.puzzleAttempt.create).toHaveBeenCalled();
    });

    it('still rates a solve after only the first two hint levels', async () => {
      const { service, prisma } = makeService();
      prisma.puzzleSolveSession.findUnique.mockResolvedValue(
        session({ step: 3, hintLevel: 2 }),
      );
      prisma.puzzle.findUnique.mockResolvedValue(puzzle({ rating: 1500 }));
      prisma.puzzleAttempt.findFirst.mockResolvedValue(null);
      prisma.user.findUnique.mockResolvedValue({ puzzleRating: 1500 });

      await service.attempt('user-1', 'p1', {
        sessionId: 's1',
        fen: solution.steps[2]!.fen,
        move: 'g8f6',
      });

      expect(prisma.user.update).toHaveBeenCalled();
    });

    it('does not move the rating when the puzzle was already solved', async () => {
      const { service, prisma } = makeService();
      prisma.puzzleSolveSession.findUnique.mockResolvedValue(
        session({ step: 3 }),
      );
      prisma.puzzle.findUnique.mockResolvedValue(puzzle());
      prisma.puzzleAttempt.findFirst.mockResolvedValue({ id: 'earlier-solve' });

      const result = await service.attempt('user-1', 'p1', {
        sessionId: 's1',
        fen: solution.steps[2]!.fen,
        move: 'g8f6',
      });

      expect(result.solved).toBe(true);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('409s a finished session instead of completing it twice', async () => {
      const { service, prisma } = makeService();
      prisma.puzzleSolveSession.findUnique.mockResolvedValue(
        session({ status: 'SOLVED', completedAt: STARTED_AT, durationMs: 1000 }),
      );

      await expect(
        service.attempt('user-1', 'p1', {
          sessionId: 's1',
          fen: solution.startFen,
          move: 'e7e5',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.puzzleAttempt.create).not.toHaveBeenCalled();
    });

    it('409s when another final submit raced the first', async () => {
      const { service, prisma } = makeService();
      prisma.puzzleSolveSession.findUnique.mockResolvedValue(session({ step: 3 }));
      prisma.puzzle.findUnique.mockResolvedValue(puzzle());
      prisma.puzzleSolveSession.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.attempt('user-1', 'p1', {
          sessionId: 's1',
          fen: solution.steps[2]!.fen,
          move: 'g8f6',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('refuses another user\'s session', async () => {
      const { service, prisma } = makeService();
      prisma.puzzleSolveSession.findUnique.mockResolvedValue(
        session({ userId: 'user-2' }),
      );

      await expect(
        service.attempt('user-1', 'p1', {
          sessionId: 's1',
          fen: solution.startFen,
          move: 'e7e5',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('404s a session that belongs to a different puzzle', async () => {
      const { service, prisma } = makeService();
      prisma.puzzleSolveSession.findUnique.mockResolvedValue(
        session({ puzzleId: 'p2' }),
      );

      await expect(
        service.attempt('user-1', 'p1', {
          sessionId: 's1',
          fen: solution.startFen,
          move: 'e7e5',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('expires an abandoned session instead of judging a move in it', async () => {
      const { service, prisma } = makeService();
      prisma.puzzleSolveSession.findUnique.mockResolvedValue(
        session({ startedAt: new Date(STARTED_AT.getTime() - 3 * 60 * 60 * 1000) }),
      );

      await expect(
        service.attempt('user-1', 'p1', {
          sessionId: 's1',
          fen: solution.startFen,
          move: 'e7e5',
        }),
      ).rejects.toBeInstanceOf(GoneException);
      expect(prisma.puzzleSolveSession.update).toHaveBeenCalledWith({
        where: { id: 's1' },
        data: expect.objectContaining({ status: 'ABANDONED' }),
      });
    });

    it('400s a stale position that is not this session\'s turn', async () => {
      const { service, prisma } = makeService();
      prisma.puzzleSolveSession.findUnique.mockResolvedValue(session({ step: 3 }));
      prisma.puzzle.findUnique.mockResolvedValue(puzzle());

      await expect(
        service.attempt('user-1', 'p1', {
          sessionId: 's1',
          fen: solution.startFen,
          move: 'e7e5',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('400s a position that is not part of the puzzle', async () => {
      const { service, prisma } = makeService();
      prisma.puzzleSolveSession.findUnique.mockResolvedValue(session());
      prisma.puzzle.findUnique.mockResolvedValue(puzzle());

      await expect(
        service.attempt('user-1', 'p1', {
          sessionId: 's1',
          fen: START,
          move: 'e2e4',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('404s an unknown session', async () => {
      const { service, prisma } = makeService();
      prisma.puzzleSolveSession.findUnique.mockResolvedValue(null);

      await expect(
        service.attempt('user-1', 'p1', {
          sessionId: 'nope',
          fen: START,
          move: 'e2e4',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('hint', () => {
    it('reveals one level at a time and names only the current step', async () => {
      const { service, prisma } = makeService();
      prisma.puzzleSolveSession.findUnique.mockResolvedValue(session());
      prisma.puzzle.findUnique.mockResolvedValue(puzzle({ themes: ['fork'] }));

      const first = await service.hint('user-1', 'p1', { sessionId: 's1' });
      expect(first.level).toBe(1);
      expect(first.text).toContain('fork');
      expect(first.square).toBeNull();

      prisma.puzzleSolveSession.findUnique.mockResolvedValue(
        session({ hintLevel: 1 }),
      );
      const second = await service.hint('user-1', 'p1', { sessionId: 's1' });
      expect(second).toEqual(
        expect.objectContaining({ level: 2, square: 'e7' }),
      );

      prisma.puzzleSolveSession.findUnique.mockResolvedValue(
        session({ hintLevel: 2 }),
      );
      const third = await service.hint('user-1', 'p1', { sessionId: 's1' });
      expect(third).toEqual(
        expect.objectContaining({ level: 3, square: 'e5' }),
      );
      expect(prisma.puzzleSolveSession.update).toHaveBeenCalledWith({
        where: { id: 's1' },
        data: { hintLevel: 3 },
      });
    });

    it('never returns a future move or a full solution line', async () => {
      const { service, prisma } = makeService();
      prisma.puzzleSolveSession.findUnique.mockResolvedValue(session());
      prisma.puzzle.findUnique.mockResolvedValue(puzzle());

      const hint = await service.hint('user-1', 'p1', { sessionId: 's1' });

      // The current expected move is e7e5; later moves must not appear.
      expect(JSON.stringify(hint)).not.toContain('g1f3');
      expect(JSON.stringify(hint)).not.toContain('g8f6');
      expect(JSON.stringify(hint)).not.toContain('e7e5');
    });

    it('refuses a fourth hint', async () => {
      const { service, prisma } = makeService();
      prisma.puzzleSolveSession.findUnique.mockResolvedValue(
        session({ hintLevel: 3 }),
      );
      prisma.puzzle.findUnique.mockResolvedValue(puzzle());

      await expect(
        service.hint('user-1', 'p1', { sessionId: 's1' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses a hint for another user\'s session', async () => {
      const { service, prisma } = makeService();
      prisma.puzzleSolveSession.findUnique.mockResolvedValue(
        session({ userId: 'user-2' }),
      );

      await expect(
        service.hint('user-1', 'p1', { sessionId: 's1' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('refuses a hint after the solve is finished', async () => {
      const { service, prisma } = makeService();
      prisma.puzzleSolveSession.findUnique.mockResolvedValue(
        session({ status: 'SOLVED' }),
      );

      await expect(
        service.hint('user-1', 'p1', { sessionId: 's1' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('stats', () => {
    function mockSessionStats(prisma: ReturnType<typeof makeService>['prisma']) {
      prisma.puzzleSolveSession.groupBy.mockResolvedValue([
        { status: 'SOLVED', _count: { _all: 2 } },
        { status: 'ACTIVE', _count: { _all: 1 } },
      ]);
      prisma.puzzleSolveSession.aggregate.mockImplementation(
        (args: { where: { status?: string } }) =>
          Promise.resolve(
            args.where.status === 'SOLVED'
              ? { _avg: { durationMs: 4000, hintLevel: 1.5 } }
              : { _sum: { wrongMoves: 3 } },
          ),
      );
    }

    it('counts solved puzzles, streak, accuracy and per-theme progress', async () => {
      const { service, prisma } = makeService();
      mockSessionStats(prisma);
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
      expect(stats.sessions).toEqual({
        total: 3,
        solved: 2,
        abandoned: 0,
        active: 1,
      });
      expect(stats.wrongMoves).toBe(3);
      expect(stats.averageSolveMs).toBe(4000);
      expect(stats.averageHintsPerSolve).toBe(1.5);
      expect(stats.themes).toEqual(
        expect.arrayContaining([
          { theme: 'fork', attempted: 2, solved: 2, accuracy: 1 },
          { theme: 'pin', attempted: 2, solved: 1, accuracy: 0.5 },
        ]),
      );
    });

    it('reports theme progress for attempts that were never solved', async () => {
      const { service, prisma } = makeService();
      prisma.puzzleSolveSession.groupBy.mockResolvedValue([]);
      prisma.puzzleSolveSession.aggregate
        .mockResolvedValueOnce({ _avg: { durationMs: null, hintLevel: null } })
        .mockResolvedValueOnce({ _sum: { wrongMoves: null } });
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
      expect(stats.averageSolveMs).toBeNull();
      expect(stats.wrongMoves).toBe(0);
    });

    it('starts a new user at 1200 with no attempts or sessions', async () => {
      const { service, prisma } = makeService();
      prisma.puzzleSolveSession.groupBy.mockResolvedValue([]);
      prisma.puzzleSolveSession.aggregate
        .mockResolvedValueOnce({ _avg: { durationMs: null, hintLevel: null } })
        .mockResolvedValueOnce({ _sum: { wrongMoves: null } });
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
        sessions: { total: 0, solved: 0, abandoned: 0, active: 0 },
      });
    });
  });
});
