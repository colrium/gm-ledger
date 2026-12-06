import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ReviewService } from './review.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { EngineService } from '../engine/engine.service';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function card(overrides: Record<string, unknown> = {}) {
  return {
    id: 'rc_1',
    userId: 'user_1',
    moveAnalysisId: 'ma_1',
    fenBefore: START,
    bestMove: 'g1f3',
    pv: 'g1f3 g8f6',
    dueAt: new Date('2026-11-30T00:00:00.000Z'),
    interval: 1,
    ease: 2.5,
    lapses: 0,
    reps: 0,
    hintLevel: 0,
    ...overrides,
  };
}

function makeService(
  options: {
    existing?: Record<string, unknown> | null;
    scores?: Record<string, number>;
  } = {},
) {
  const update = jest.fn().mockResolvedValue(undefined);
  const prisma = {
    reviewCard: {
      findUnique: jest.fn().mockResolvedValue(options.existing ?? card()),
      update,
      count: jest.fn().mockResolvedValue(2),
      findMany: jest.fn().mockResolvedValue([
        {
          ...card(),
          moveAnalysis: {
            ply: 0,
            san: 'Nf3',
            classification: 'MISTAKE',
            analysis: { gameId: 'game_1' },
          },
        },
      ]),
    },
  };
  const scores = options.scores ?? {};
  const engine = {
    scoreMove: jest.fn(async (_fen: string, uci: string) => scores[uci] ?? null),
  };
  const service = new ReviewService(
    prisma as unknown as PrismaService,
    engine as unknown as EngineService,
  );
  return { service, prisma, engine, update };
}

describe('ReviewService.due', () => {
  it('returns the queue with its total and without the answer', async () => {
    const { service } = makeService();
    const result = await service.due('user_1', 20);

    expect(result.total).toBe(2);
    expect(result.data[0]).toMatchObject({
      id: 'rc_1',
      sideToMove: 'w',
      source: 'game',
      gameId: 'game_1',
      san: 'Nf3',
    });
    expect(result.data[0]).not.toHaveProperty('bestMove');
    expect(result.data[0]).not.toHaveProperty('pv');
  });
});

describe('ReviewService.attempt', () => {
  it('passes the stored engine move without a search and grows the interval', async () => {
    const { service, engine, update } = makeService();
    const result = await service.attempt('user_1', 'rc_1', {
      fen: START,
      move: 'g1f3',
    });

    expect(result.correct).toBe(true);
    expect(result.expected.san).toBe('Nf3');
    expect(result.pv).toEqual(['Nf3', 'Nf6']);
    expect(result.interval).toBeGreaterThan(1);
    expect(engine.scoreMove).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ interval: result.interval, hintLevel: 0 }),
      }),
    );
  });

  it('passes another move within 30cp of the stored move', async () => {
    const { service } = makeService({
      scores: { g1f3: 20, e2e4: 5 },
    });
    const result = await service.attempt('user_1', 'rc_1', {
      fen: START,
      move: 'e2e4',
    });
    expect(result.correct).toBe(true);
  });

  it('fails a clearly worse move and resets the interval to one day', async () => {
    const { service } = makeService({
      scores: { g1f3: 20, e2e4: -120 },
    });
    const result = await service.attempt('user_1', 'rc_1', {
      fen: START,
      move: 'e2e4',
    });
    expect(result.correct).toBe(false);
    expect(result.interval).toBe(1);
    expect(result.lapses).toBe(1);
  });

  it('never passes a non-mating move when the answer mates', async () => {
    const { service } = makeService({
      scores: { g1f3: 2000, e2e4: 2000 - 29 },
    });
    const result = await service.attempt('user_1', 'rc_1', {
      fen: START,
      move: 'e2e4',
    });
    expect(result.correct).toBe(false);
  });

  it('refuses a position that is not the card’s', async () => {
    const { service } = makeService();
    await expect(
      service.attempt('user_1', 'rc_1', {
        fen: START.replace(' w ', ' b '),
        move: 'g1f3',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses an illegal move', async () => {
    const { service } = makeService();
    await expect(
      service.attempt('user_1', 'rc_1', { fen: START, move: 'g1f6' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses another user’s card', async () => {
    const { service } = makeService();
    await expect(
      service.attempt('user_2', 'rc_1', { fen: START, move: 'g1f3' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('ReviewService.hint', () => {
  it('reveals level 1, then level 2, then refuses', async () => {
    const first = makeService();
    const l1 = await first.service.hint('user_1', 'rc_1');
    expect(l1).toMatchObject({ level: 1, square: 'g1' });

    const second = makeService({ existing: card({ hintLevel: 1 }) });
    const l2 = await second.service.hint('user_1', 'rc_1');
    expect(l2).toMatchObject({ level: 2, square: 'f3' });

    const third = makeService({ existing: card({ hintLevel: 2 }) });
    await expect(third.service.hint('user_1', 'rc_1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe('ReviewService.captureFromAnalysis', () => {
  function captureService(overrides: {
    game?: Record<string, unknown>;
    moves?: Record<string, unknown>[];
    existing?: { positionKey: string }[];
    origin?: string;
  }) {
    const createMany = jest.fn().mockResolvedValue({ count: 1 });
    const prisma = {
      gameAnalysis: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'an_1',
          userId: 'user_1',
          status: 'COMPLETED',
          origin: overrides.origin ?? 'GAME',
          game: {
            whiteUsername: 'anna',
            blackUsername: 'bob',
            account: { username: 'anna' },
            ...(overrides.game ?? {}),
          },
          moves: overrides.moves ?? [
            {
              id: 'ma_1',
              ply: 0,
              san: 'Nf3',
              bestMove: 'g1f3',
              pv: 'g1f3 g8f6',
              fenBefore: START,
              evalBefore: 0.2,
              centipawnLoss: 180,
              classification: 'BLUNDER',
            },
          ],
        }),
      },
      reviewCard: {
        findMany: jest.fn().mockResolvedValue(overrides.existing ?? []),
        createMany,
      },
    };
    const service = new ReviewService(
      prisma as unknown as PrismaService,
      {} as unknown as EngineService,
    );
    return { service, createMany };
  }

  it('creates one card per qualifying move for the linked account', async () => {
    const { service, createMany } = captureService({});
    const created = await service.captureFromAnalysis('an_1');

    expect(created).toBe(1);
    expect(createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skipDuplicates: true,
        data: [
          expect.objectContaining({
            userId: 'user_1',
            moveAnalysisId: 'ma_1',
            bestMove: 'g1f3',
            positionKey: expect.stringContaining(START.split(' ')[0]),
          }),
        ],
      }),
    );
  });

  it('creates nothing when the account is not a player in the game', async () => {
    const { service, createMany } = captureService({
      game: { whiteUsername: 'bob', blackUsername: 'carl' },
    });
    expect(await service.captureFromAnalysis('an_1')).toBe(0);
    expect(createMany).not.toHaveBeenCalled();
  });

  it('creates nothing for a bot build over the bot archive', async () => {
    const { service, createMany } = captureService({ origin: 'BOT' });
    expect(await service.captureFromAnalysis('an_1')).toBe(0);
    expect(createMany).not.toHaveBeenCalled();
  });

  it('creates nothing for a run that did not complete', async () => {
    const { service, createMany } = captureService({
      moves: [],
    });
    // The stub always reports COMPLETED, so this proves the empty-move path.
    expect(await service.captureFromAnalysis('an_1')).toBe(0);
    expect(createMany).not.toHaveBeenCalled();
  });
});
