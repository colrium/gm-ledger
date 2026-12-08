import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  TrainingService,
  fuzzyScore,
  parseTrainingColor,
  reviewIntervalDays,
  scheduleReview,
} from './training.service';
import type { PrismaService } from '../prisma/prisma.service';

const OPENING = {
  id: 'o1',
  eco: 'C20',
  name: "King's Pawn Game",
  moves: 'e4 e5 Nf3 Nc6 Bb5',
  fenAfter: null,
  source: 'lichess',
};

function makeService(
  options: {
    opening?: typeof OPENING | null;
    total?: number;
    drills?: Record<string, unknown>[];
    openings?: Record<string, unknown>[];
    practised?: Record<string, unknown>[];
    drillRow?: {
      reps: number;
      lapses: number;
      lastTrainedAt?: Date | null;
    } | null;
    nextDueAt?: { dueAt: Date | null } | null;
  } = {},
) {
  const upsert = jest.fn().mockResolvedValue(undefined);
  const prisma = {
    opening: {
      count: jest.fn().mockResolvedValue(options.total ?? 1),
      findMany: jest
        .fn()
        .mockResolvedValue(
          options.openings ??
            (options.opening === null ? [] : [options.opening ?? OPENING]),
        ),
      findUnique: jest
        .fn()
        .mockResolvedValue(
          options.opening === null ? null : options.opening ?? OPENING,
        ),
    },
    openingDrill: {
      upsert,
      aggregate: jest.fn().mockResolvedValue({
        _sum: { attempts: 10, correct: 8, wrong: 2, completed: 3 },
      }),
      findMany: jest.fn().mockResolvedValue(options.drills ?? []),
      groupBy: jest.fn().mockResolvedValue(options.practised ?? []),
      findUnique: jest
        .fn()
        .mockResolvedValue(
          options.drillRow
            ? { lastTrainedAt: null, ...options.drillRow }
            : null,
        ),
      findFirst: jest.fn().mockResolvedValue(options.nextDueAt ?? null),
    },
  };
  const service = new TrainingService(prisma as unknown as PrismaService);
  return { service, prisma, upsert };
}

describe('TrainingService.next', () => {
  it('starts a White drill at the start without revealing a move', async () => {
    const { service } = makeService();
    const drill = await service.next('u1', 'w');

    expect(drill).toMatchObject({
      id: 'o1',
      color: 'w',
      line: [],
      yourMoveIndex: 0,
      yourMoves: 3,
      plies: 5,
    });
    expect(drill.fen).toContain(' w ');
  });

  it("puts White's first book move on the board for a Black drill", async () => {
    const { service } = makeService();
    const drill = await service.next('u1', 'b');

    expect(drill.line).toEqual(['e4']);
    expect(drill.fen).toContain(' b ');
    expect(drill.yourMoveIndex).toBe(1);
    expect(drill.yourMoves).toBe(2);
  });

  it('never serves a colour the line has no move for', async () => {
    const { service } = makeService({
      opening: { ...OPENING, moves: 'e4' },
    });
    await expect(service.next('u1', 'b')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

describe('TrainingService.next with a chosen opening', () => {
  it('serves the picked line instead of a random one', async () => {
    const { service, prisma } = makeService({
      opening: {
        ...OPENING,
        id: 'picked',
        name: 'Ruy Lopez',
        moves: 'e4 e5 Nf3 Nc6 Bb5',
      },
    });
    const drill = await service.next('u1', 'w', 'picked');

    expect(prisma.opening.findUnique).toHaveBeenCalledWith({
      where: { id: 'picked' },
    });
    expect(prisma.opening.findMany).not.toHaveBeenCalled();
    expect(drill).toMatchObject({ id: 'picked', name: 'Ruy Lopez', line: [] });
  });

  it('refuses a line with no move for the chosen colour', async () => {
    const { service } = makeService({ opening: { ...OPENING, moves: 'e4' } });
    await expect(service.next('u1', 'b', 'o1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('reports an unknown opening', async () => {
    const { service } = makeService({ opening: null });
    await expect(service.next('u1', 'w', 'nope')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

describe('TrainingService.openings', () => {
  it('lists drillable lines for the colour and skips short ones', async () => {
    const { service } = makeService({
      openings: [
        { ...OPENING, id: 'w1', name: 'One move only', moves: 'e4' },
        { ...OPENING, id: 'w2', name: 'Two moves', moves: 'e4 e5' },
      ],
    });
    const page = await service.openings('b');

    expect(page.items.map((item) => item.id)).toEqual(['w2']);
    expect(page.items[0]).toMatchObject({
      plies: 2,
      moves: ['e4', 'e5'],
      yourMoves: 1,
    });
    expect(page.truncated).toBe(false);
  });

  it('searches names and ECO prefixes', async () => {
    const { service, prisma } = makeService({ openings: [OPENING] });
    const page = await service.openings('w', '  ruy  ', 10);

    expect(prisma.opening.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { name: { contains: 'ruy', mode: 'insensitive' } },
            { eco: { startsWith: 'RUY' } },
          ],
        },
        take: 400,
      }),
    );
    expect(page.items).toHaveLength(1);
    expect(page.truncated).toBe(false);
    expect(page.approximate).toBe(false);
  });
});

describe('TrainingService.openings with a typo', () => {
  it('finds near names when the query is misspelled', async () => {
    const { service, prisma } = makeService({ openings: [] });
    (prisma.opening.findMany as jest.Mock)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          ...OPENING,
          id: 's1',
          name: 'Sicilian Defense: Najdorf',
          moves: 'e4 c5 Nf3 d6',
        },
        {
          ...OPENING,
          id: 's2',
          name: 'French Defense',
          moves: 'e4 e6 d4',
        },
      ]);

    const page = await service.openings('w', 'sicilan');

    expect(page.items.map((item) => item.name)).toEqual([
      'Sicilian Defense: Najdorf',
    ]);
    expect(page.approximate).toBe(true);
  });

  it('keeps exact matches ahead of close ones', async () => {
    const { service, prisma } = makeService({ openings: [] });
    const exact = {
      ...OPENING,
      id: 'r1',
      name: 'Ruy Lopez',
      moves: 'e4 e5 Nf3 Nc6 Bb5',
    };
    (prisma.opening.findMany as jest.Mock)
      .mockResolvedValueOnce([exact])
      .mockResolvedValueOnce([
        {
          ...OPENING,
          id: 'r2',
          name: 'Ruy Lopez: Berlin',
          moves: 'e4 e5 Nf3 Nc6 Bb5 Nf6',
        },
        {
          ...OPENING,
          id: 'x',
          name: 'Italian Game',
          moves: 'e4 e5 Nf3 Nc6 Bc4',
        },
      ]);

    const page = await service.openings('w', 'ruy lopez');

    expect(page.items.map((item) => item.id)).toEqual(['r1', 'r2']);
    expect(page.approximate).toBe(true);
  });

  it('invents nothing when no name is close', async () => {
    const { service, prisma } = makeService({ openings: [] });
    (prisma.opening.findMany as jest.Mock)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([OPENING]);

    const page = await service.openings('w', 'qwxzz');

    expect(page.items).toEqual([]);
    expect(page.approximate).toBe(false);
  });
});

describe('fuzzyScore', () => {
  it('tolerates one typo inside a word', () => {
    expect(fuzzyScore('sicilan', 'Sicilian Defense')).toBeGreaterThan(0.8);
    expect(fuzzyScore('ruy lopes', 'Ruy Lopez')).toBeGreaterThan(0.7);
  });

  it('does not match an unrelated name', () => {
    expect(fuzzyScore('sicilian', 'French Defense')).toBeLessThan(0.7);
  });

  it('ranks a name that opens with the word above one that mentions it', () => {
    expect(fuzzyScore('sicilan', 'Sicilian Defense')).toBeGreaterThan(
      fuzzyScore('sicilan', 'Benoni Defense: Franco-Sicilian Hybrid'),
    );
  });
});

describe('TrainingService.families', () => {
  it('groups by the name before the colon for the colour asked for', async () => {
    const { service } = makeService({
      openings: [
        {
          ...OPENING,
          id: 'a',
          eco: 'B20',
          name: 'Sicilian Defense: A',
          moves: 'e4 c5',
        },
        {
          ...OPENING,
          id: 'b',
          eco: 'B21',
          name: 'Sicilian Defense: B',
          moves: 'e4 c5 d4',
        },
        { ...OPENING, id: 'c', name: "King's Pawn Game", moves: 'e4' },
      ],
    });

    const families = await service.families('b');

    expect(families).toEqual([
      { key: 'Sicilian Defense', name: 'Sicilian Defense', count: 2 },
    ]);
  });

  it('groups by ECO code when asked', async () => {
    const { service } = makeService({
      openings: [
        { ...OPENING, id: 'a', eco: 'C60', name: 'Ruy Lopez', moves: 'e4 e5' },
        {
          ...OPENING,
          id: 'b',
          eco: 'C60',
          name: 'Ruy Lopez: Alapin',
          moves: 'e4 e5 Nf3',
        },
        { ...OPENING, id: 'c', eco: 'C20', name: 'King\'s Pawn', moves: 'e4 e5' },
      ],
    });

    const families = await service.families('w', 'eco');

    expect(families).toEqual([
      { key: 'C60', name: 'C60', count: 2 },
      { key: 'C20', name: 'C20', count: 1 },
    ]);
  });
});

describe('TrainingService.walkthrough', () => {
  const SELECTED = {
    ...OPENING,
    id: 'sel',
    eco: 'C70',
    name: 'Ruy Lopez: Morphy',
    moves: 'e4 e5 Nf3 Nc6 Bb5 a6',
  };

  it('shows the selected line then one line per divergence', async () => {
    const { service, prisma } = makeService({
      opening: SELECTED,
      openings: [
        SELECTED,
        {
          ...OPENING,
          id: 'berlin',
          name: 'Ruy Lopez: Berlin',
          moves: 'e4 e5 Nf3 Nc6 Bb5 Nf6',
        },
        {
          ...OPENING,
          id: 'berlin2',
          name: 'Ruy Lopez: Berlin, Rio',
          moves: 'e4 e5 Nf3 Nc6 Bb5 Nf6 d3',
        },
        {
          ...OPENING,
          id: 'exchange',
          name: 'Ruy Lopez: Exchange',
          moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6',
        },
        {
          ...OPENING,
          id: 'prefix',
          name: 'Ruy Lopez',
          moves: 'e4 e5 Nf3',
        },
      ],
    });

    const variations = await service.walkthrough('sel', 'w');

    expect(prisma.opening.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { name: { startsWith: 'Ruy Lopez' } },
      }),
    );
    expect(variations.map((item) => [item.name, item.selected])).toEqual([
      ['Ruy Lopez: Morphy', true],
      ['Ruy Lopez: Berlin', false],
      ['Ruy Lopez: Exchange', false],
    ]);
    expect(variations[0].moves).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']);
    // The client names the branch on the board at that ply, so the divergence
    // point travels with the line; the selected line has none.
    expect(variations.map((item) => item.divergesAtPly)).toEqual([-1, 5, 6]);
    expect(variations.map((item) => item.divergesWith)).toEqual([
      null,
      'Nf6',
      'Bxc6',
    ]);
  });

  it('drops family lines without a move for the colour', async () => {
    const { service } = makeService({
      opening: SELECTED,
      openings: [
        SELECTED,
        {
          ...OPENING,
          id: 'white-only',
          name: 'Ruy Lopez: Early',
          moves: 'e4',
        },
      ],
    });

    const variations = await service.walkthrough('sel', 'b');

    expect(variations.map((item) => item.id)).toEqual(['sel']);
  });

  it('reports an unknown opening', async () => {
    const { service } = makeService({ opening: null });
    await expect(service.walkthrough('nope', 'w')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('refuses a line with no move for the colour', async () => {
    const { service } = makeService({
      opening: { ...SELECTED, moves: 'e4' },
    });
    await expect(service.walkthrough('sel', 'b')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe('TrainingService.attempt', () => {
  it('advances through the opponent reply after the correct move', async () => {
    const { service, upsert } = makeService();
    const result = await service.attempt('u1', 'o1', {
      color: 'w',
      line: [],
      move: 'e4',
    });

    expect(result).toMatchObject({
      correct: true,
      expected: null,
      line: ['e4', 'e5'],
      completed: false,
      yourMoves: 3,
      plies: 5,
    });
    expect(result.fen).toContain(' w ');
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          attempts: { increment: 1 },
          correct: { increment: 1 },
        }),
      }),
    );
  });

  it('reveals the book move and leaves the line untouched on a miss', async () => {
    const { service, upsert } = makeService();
    const result = await service.attempt('u1', 'o1', {
      color: 'w',
      line: [],
      move: 'd4',
    });

    expect(result).toMatchObject({
      correct: false,
      expected: 'e4',
      line: [],
      completed: false,
    });
    expect(result.fen).not.toContain('d4');
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ wrong: { increment: 1 } }),
      }),
    );
  });

  it('completes the drill on the last book move', async () => {
    const { service, upsert } = makeService();
    const result = await service.attempt('u1', 'o1', {
      color: 'w',
      line: ['e4', 'e5', 'Nf3', 'Nc6'],
      move: 'Bb5',
    });

    expect(result.completed).toBe(true);
    expect(result.line).toHaveLength(5);
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ completed: { increment: 1 } } as object),
      }),
    );
  });

  it('refuses an attempt when it is the opponent turn', async () => {
    const { service } = makeService();
    await expect(
      service.attempt('u1', 'o1', { color: 'b', line: [], move: 'e4' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses a prefix that is not in the stored line', async () => {
    const { service } = makeService();
    await expect(
      service.attempt('u1', 'o1', { color: 'w', line: ['d4'], move: 'Nf3' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('TrainingService.overview', () => {
  it('reports the stored totals and the correct accuracy', async () => {
    const { service } = makeService({
      drills: [
        {
          attempts: 4,
          correct: 3,
          completed: 1,
          lastTrainedAt: new Date('2026-12-05T00:00:00.000Z'),
          opening: {
            id: 'o1',
            eco: 'C20',
            name: "King's Pawn Game",
            moves: 'e4 e5 Nf3',
          },
        },
      ],
      practised: [{ openingId: 'o1' }],
    });
    const overview = await service.overview('u1');

    expect(overview).toMatchObject({
      attempts: 10,
      correct: 8,
      wrong: 2,
      completed: 3,
      accuracy: 80,
      openingsPractised: 1,
    });
    expect(overview.lines[0]).toMatchObject({
      id: 'o1',
      name: "King's Pawn Game",
      plies: 3,
      attempts: 4,
    });
  });

  it('counts a line trained as both colours as one opening', async () => {
    const { service, prisma } = makeService({
      drills: [
        {
          attempts: 2,
          correct: 2,
          completed: 1,
          lastTrainedAt: new Date('2026-12-06T00:00:00.000Z'),
          opening: { id: 'o1', eco: 'C20', name: 'KP', moves: 'e4 e5' },
        },
        {
          attempts: 1,
          correct: 0,
          completed: 0,
          lastTrainedAt: new Date('2026-12-05T00:00:00.000Z'),
          opening: { id: 'o1', eco: 'C20', name: 'KP', moves: 'e4 e5' },
        },
      ],
      // Both drill rows share one opening.
      practised: [{ openingId: 'o1' }],
    });

    const overview = await service.overview('u1');

    expect(prisma.openingDrill.groupBy).toHaveBeenCalledWith({
      by: ['openingId'],
      where: { userId: 'u1' },
    });
    expect(overview.openingsPractised).toBe(1);
    expect(overview.lines).toHaveLength(2);
  });
});

describe('TrainingService.record by colour', () => {
  it('keeps White and Black practice in separate rows', async () => {
    const { service, upsert } = makeService();

    await service.attempt('u1', 'o1', { color: 'w', line: [], move: 'e4' });
    await service.attempt('u1', 'o1', { color: 'b', line: ['e4'], move: 'e5' });

    expect(upsert).toHaveBeenCalledTimes(2);
    expect(upsert.mock.calls[0][0].where).toEqual({
      userId_openingId_color: { userId: 'u1', openingId: 'o1', color: 'w' },
    });
    expect(upsert.mock.calls[0][0].create).toMatchObject({ color: 'w' });
    expect(upsert.mock.calls[1][0].where).toEqual({
      userId_openingId_color: { userId: 'u1', openingId: 'o1', color: 'b' },
    });
    expect(upsert.mock.calls[1][0].create).toMatchObject({ color: 'b' });
  });
});

describe('parseTrainingColor', () => {
  it('accepts the two drill colours', () => {
    expect(parseTrainingColor('w')).toBe('w');
    expect(parseTrainingColor('b')).toBe('b');
  });

  it('refuses anything else stored in the column', () => {
    expect(() => parseTrainingColor('W')).toThrow(BadRequestException);
    expect(() => parseTrainingColor(null)).toThrow(BadRequestException);
  });
});

describe('scheduleReview', () => {
  const NOW = new Date('2026-12-08T12:00:00.000Z');
  const inDays = (days: number) =>
    new Date(NOW.getTime() + days * 24 * 60 * 60 * 1000);

  it('sends a first clean pass back in one day', () => {
    expect(scheduleReview({ reps: 0, lapses: 0 }, 'clean', NOW)).toEqual({
      dueAt: inDays(1),
      intervalDays: 1,
      reps: 1,
      lapses: 0,
      lastOutcome: 'clean',
    });
  });

  it('walks the ladder on consecutive clean passes', () => {
    expect(reviewIntervalDays(0)).toBe(1);
    expect([1, 2, 3, 4, 5, 6, 7].map((reps) => reviewIntervalDays(reps))).toEqual(
      [1, 3, 7, 16, 35, 75, 120],
    );
    expect(scheduleReview({ reps: 2, lapses: 1 }, 'clean', NOW)).toMatchObject({
      intervalDays: 7,
      reps: 3,
      lapses: 1,
    });
  });

  it('caps the interval and the rep count at 120 days', () => {
    expect(scheduleReview({ reps: 6, lapses: 0 }, 'clean', NOW)).toMatchObject({
      dueAt: inDays(120),
      intervalDays: 120,
      reps: 7,
    });
    expect(scheduleReview({ reps: 7, lapses: 0 }, 'clean', NOW)).toMatchObject({
      dueAt: inDays(120),
      intervalDays: 120,
      reps: 7,
    });
  });

  it('demotes one rung on a miss without counting a lapse', () => {
    expect(scheduleReview({ reps: 3, lapses: 2 }, 'miss', NOW)).toEqual({
      dueAt: inDays(3),
      intervalDays: 3,
      reps: 2,
      lapses: 2,
      lastOutcome: 'miss',
    });
  });

  it('floors a miss at one day', () => {
    expect(scheduleReview({ reps: 0, lapses: 0 }, 'miss', NOW)).toMatchObject({
      dueAt: inDays(1),
      intervalDays: 1,
      reps: 0,
    });
    expect(scheduleReview({ reps: 1, lapses: 0 }, 'miss', NOW)).toMatchObject({
      dueAt: inDays(1),
      intervalDays: 1,
      reps: 0,
    });
  });

  it('resets the ladder and counts a lapse when the pass is unfinished', () => {
    expect(scheduleReview({ reps: 5, lapses: 2 }, 'unfinished', NOW)).toEqual({
      dueAt: inDays(1),
      intervalDays: 1,
      reps: 0,
      lapses: 3,
      lastOutcome: 'unfinished',
    });
  });
});

describe('TrainingService.queue', () => {
  const NOW = new Date('2026-12-08T12:00:00.000Z');

  const drill = (over: Record<string, unknown> = {}) => ({
    id: 'd1',
    color: 'w',
    dueAt: null,
    lastTrainedAt: new Date('2026-12-01T00:00:00.000Z'),
    reps: 0,
    lapses: 0,
    lastOutcome: null,
    opening: {
      id: 'o1',
      eco: 'C20',
      name: "King's Pawn Game",
      moves: 'e4 e5',
    },
    ...over,
  });

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW.getTime() });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('lists never-reviewed lines before overdue ones, most overdue first', async () => {
    const { service } = makeService({
      drills: [
        drill({
          id: 'd1',
          dueAt: new Date('2026-12-05T00:00:00.000Z'),
        }),
        drill({
          id: 'd2',
          dueAt: null,
          reps: 2,
          lastOutcome: 'clean',
          opening: { id: 'o2', eco: 'C50', name: 'Italian Game', moves: 'e4 e5' },
        }),
        drill({
          id: 'd3',
          color: 'b',
          dueAt: new Date('2026-12-07T00:00:00.000Z'),
          opening: { id: 'o3', eco: 'B20', name: 'Sicilian Defense', moves: 'e4 c5' },
        }),
      ],
      nextDueAt: { dueAt: new Date('2026-12-09T00:00:00.000Z') },
    });

    const queue = await service.queue('u1');

    expect(queue.items.map((item) => [item.id, item.color])).toEqual([
      ['o2', 'w'],
      ['o1', 'w'],
      ['o3', 'b'],
    ]);
    expect(queue.items[0]).toMatchObject({
      reps: 2,
      lastOutcome: 'clean',
      plies: 2,
      yourMoves: 1,
    });
    expect(queue.due).toBe(3);
    expect(queue.nextDueAt).toEqual(new Date('2026-12-09T00:00:00.000Z'));
  });

  it('skips a row whose colour has no move in the line', async () => {
    const { service } = makeService({
      drills: [
        drill({
          color: 'b',
          opening: { id: 'o1', eco: 'C20', name: 'One mover', moves: 'e4' },
        }),
      ],
    });

    const queue = await service.queue('u1');

    expect(queue.items).toEqual([]);
    expect(queue.due).toBe(0);
  });

  it('caps the list at 20 and still reports the whole due count', async () => {
    const { service } = makeService({
      drills: Array.from({ length: 25 }, (_, i) =>
        drill({
          id: `d${i}`,
          opening: {
            id: `o${i}`,
            eco: 'C20',
            name: `Line ${i}`,
            moves: 'e4 e5',
          },
        }),
      ),
    });

    const queue = await service.queue('u1');

    expect(queue.items).toHaveLength(20);
    expect(queue.due).toBe(25);
    expect(queue.nextDueAt).toBeNull();
  });

  it('names no next date when nothing is waiting', async () => {
    const { service } = makeService({ drills: [], nextDueAt: null });

    const queue = await service.queue('u1');

    expect(queue).toEqual({ items: [], due: 0, nextDueAt: null });
  });
});

describe('TrainingService.review', () => {
  const NOW = new Date('2026-12-08T12:00:00.000Z');
  const inDays = (days: number) =>
    new Date(NOW.getTime() + days * 24 * 60 * 60 * 1000);

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW.getTime() });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('promotes a clean pass and returns the new due date', async () => {
    const { service, upsert } = makeService({
      drillRow: { reps: 1, lapses: 0 },
    });

    const card = await service.review('u1', 'o1', {
      color: 'w',
      wrong: 0,
      completed: true,
    });

    expect(card).toMatchObject({
      id: 'o1',
      color: 'w',
      plies: 5,
      yourMoves: 3,
      reps: 2,
      lapses: 0,
      lastOutcome: 'clean',
      intervalDays: 3,
    });
    expect(card.dueAt).toEqual(inDays(3));
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId_openingId_color: {
            userId: 'u1',
            openingId: 'o1',
            color: 'w',
          },
        },
        update: expect.objectContaining({
          intervalDays: 3,
          reps: 2,
          lastOutcome: 'clean',
        }),
      }),
    );
  });

  it('demotes one rung on a finished pass with a miss', async () => {
    const { service } = makeService({ drillRow: { reps: 3, lapses: 2 } });

    const card = await service.review('u1', 'o1', {
      color: 'w',
      wrong: 1,
      completed: true,
    });

    expect(card).toMatchObject({
      reps: 2,
      lapses: 2,
      lastOutcome: 'miss',
      intervalDays: 3,
    });
    expect(card.dueAt).toEqual(inDays(3));
  });

  it('resets and counts a lapse when the pass is unfinished', async () => {
    const { service } = makeService({ drillRow: { reps: 4, lapses: 0 } });

    const card = await service.review('u1', 'o1', {
      color: 'w',
      wrong: 2,
      completed: false,
    });

    // An unfinished pass is a lapse, not a miss, whatever it reported.
    expect(card).toMatchObject({
      reps: 0,
      lapses: 1,
      lastOutcome: 'unfinished',
      intervalDays: 1,
    });
    expect(card.dueAt).toEqual(inDays(1));
  });

  it('clamps a wrong count larger than the line', async () => {
    const { service } = makeService({ drillRow: { reps: 1, lapses: 0 } });

    const card = await service.review('u1', 'o1', {
      color: 'w',
      wrong: 99,
      completed: true,
    });

    expect(card).toMatchObject({
      reps: 0,
      lastOutcome: 'miss',
      intervalDays: 1,
    });
  });

  it('creates the drill row for a line with no practice yet', async () => {
    const { service, upsert } = makeService({ drillRow: null });

    const card = await service.review('u1', 'o1', {
      color: 'b',
      wrong: 0,
      completed: true,
    });

    expect(card).toMatchObject({ reps: 1, lapses: 0, lastTrainedAt: null });
    expect(upsert.mock.calls[0][0].create).toMatchObject({
      userId: 'u1',
      openingId: 'o1',
      color: 'b',
      reps: 1,
      lapses: 0,
      intervalDays: 1,
      lastOutcome: 'clean',
    });
  });

  it('refuses a colour the line has no move for', async () => {
    const { service } = makeService({ opening: { ...OPENING, moves: 'e4' } });

    await expect(
      service.review('u1', 'o1', { color: 'b', wrong: 0, completed: true }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('reports an unknown opening', async () => {
    const { service } = makeService({ opening: null });

    await expect(
      service.review('u1', 'nope', { color: 'w', wrong: 0, completed: true }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
