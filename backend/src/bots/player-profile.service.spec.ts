import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PlayerProfileService } from './player-profile.service';
import type { EngineEvaluation } from '../engine/stockfish.service';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4_FEN = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

function game(index: number, overrides: Record<string, unknown> = {}) {
  return {
    id: `game_${index}`,
    pgn: '1. e4 e5 2. Nf3 Nc6',
    whiteUsername: 'rival',
    blackUsername: 'someone',
    whiteRating: 1600,
    blackRating: 1500,
    account: { lichessToken: null },
    analysis: null,
    ...overrides,
  };
}

function makeService(overrides: {
  games?: unknown[];
  ownAccount?: unknown;
  profile?: unknown;
} = {}) {
  const prisma = {
    game: { findMany: jest.fn().mockResolvedValue(overrides.games ?? []) },
    platformAccount: {
      findFirst: jest.fn().mockResolvedValue(overrides.ownAccount ?? null),
    },
    playerProfile: {
      upsert: jest.fn().mockImplementation(({ create }) => ({
        ...create,
        generatedAt: new Date('2026-11-30T10:00:00.000Z'),
      })),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(overrides.profile ?? null),
    },
  };
  const stockfish = {
    evaluate: jest.fn().mockResolvedValue({
      depth: 10,
      bestMove: 'e2e4',
      lines: [
        { multipv: 1, cp: 30, move: 'e2e4' },
        { multipv: 2, cp: 20, move: 'd2d4' },
      ],
    } satisfies EngineEvaluation),
  };
  const analysis = { enqueue: jest.fn().mockResolvedValue({}) };
  const service = new PlayerProfileService(
    prisma as never,
    stockfish as never,
    analysis as never,
  );
  return { service, prisma, stockfish, analysis };
}

describe('PlayerProfileService.build', () => {
  it('needs a minimum sample and says how many games it found', async () => {
    const { service, prisma } = makeService({ games: [game(1), game(2)] });

    await expect(service.build('user_1', 'rival')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.build('user_1', 'rival')).rejects.toThrow(/found 2/);
    expect(prisma.playerProfile.upsert).not.toHaveBeenCalled();
  });

  it('rejects an empty username before touching the database', async () => {
    const { service, prisma } = makeService();
    await expect(service.build('user_1', '  ')).rejects.toThrow(/1 to 40/);
    expect(prisma.game.findMany).not.toHaveBeenCalled();
  });

  it('stores the tree and loss table and returns a profile catalog row', async () => {
    const { service, prisma, analysis } = makeService({
      games: Array.from({ length: 6 }, (_, index) => game(index)),
      ownAccount: { id: 'account_1' },
    });

    const { bot, queued } = await service.build('user_1', 'Rival');

    expect(queued).toBe(0);
    expect(analysis.enqueue).not.toHaveBeenCalled();
    expect(bot).toMatchObject({ id: 'profile:rival', label: 'rival', rating: 1600 });
    expect(bot.description).toContain('Not their exact play');
    const stored = prisma.playerProfile.upsert.mock.calls[0][0];
    expect(stored.where).toEqual({ userId_key: { userId: 'user_1', key: 'rival' } });
    expect(stored.create.openingTree).toContainEqual(
      expect.objectContaining({ fen: START_FEN, san: 'e4', count: 6 }),
    );
    expect(stored.create.gamesUsed).toBe(6);
  });

  it('queues a rival’s unanalysed public games, capped at 30', async () => {
    const games = Array.from({ length: 40 }, (_, index) => game(index));
    const { service, analysis } = makeService({ games });

    const { queued } = await service.build('user_1', 'rival');

    expect(queued).toBe(30);
    expect(analysis.enqueue).toHaveBeenCalledTimes(30);
    expect(analysis.enqueue).toHaveBeenCalledWith('game_0', undefined, 'user_1');
  });

  it('never queues private (token-imported) rival games', async () => {
    const games = [
      ...Array.from({ length: 5 }, (_, index) => game(index)),
      ...Array.from({ length: 5 }, (_, index) =>
        game(10 + index, { account: { lichessToken: 'secret' } }),
      ),
    ];
    const { service, analysis } = makeService({ games });

    await service.build('user_1', 'rival');

    const queuedIds = analysis.enqueue.mock.calls.map((call) => call[0]);
    expect(queuedIds).not.toContain('game_10');
    expect(queuedIds).toHaveLength(5);
  });

  it('uses a completed analysis for the loss table and skips a running one', async () => {
    const { service, prisma } = makeService({
      games: [
        ...Array.from({ length: 5 }, (_, index) => game(index)),
        game(20, {
          analysis: {
            status: 'COMPLETED',
            moves: [
              { ply: 0, centipawnLoss: 0 },
              { ply: 1, centipawnLoss: 500 },
              { ply: 2, centipawnLoss: 40 },
            ],
          },
        }),
        game(21, {
          analysis: {
            status: 'RUNNING',
            moves: [{ ply: 0, centipawnLoss: 300 }],
          },
        }),
      ],
      ownAccount: { id: 'account_1' },
    });

    await service.build('user_1', 'rival');

    const stored = prisma.playerProfile.upsert.mock.calls[0][0].create;
    // Both moves at even plies are the rival's; the odd-ply 500 is the
    // opponent's and the running analysis is ignored.
    expect(stored.lossTable.opening).toEqual([0, 40]);
  });
});

describe('PlayerProfileService.play', () => {
  it('404s for a profile that was never built', async () => {
    const { service } = makeService();
    await expect(service.play('user_1', START_FEN, 'profile:rival')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('plays the stored opening choice without calling the engine', async () => {
    const { service, stockfish } = makeService({
      profile: {
        key: 'rival',
        username: 'rival',
        rating: 1600,
        gamesUsed: 6,
        openingTree: [{ fen: START_FEN, san: 'd4', count: 2 }],
        lossTable: { opening: [], middlegame: [], endgame: [] },
        generatedAt: new Date(),
      },
    });

    const move = await service.play('user_1', START_FEN, 'profile:rival');

    expect(move.san).toBe('d4');
    expect(move.rating).toBe(1600);
    expect(move.source).toBe('tree');
    expect(stockfish.evaluate).not.toHaveBeenCalled();
  });

  it('falls back to the engine when the stored move is illegal here', async () => {
    const { service, stockfish } = makeService({
      profile: {
        key: 'rival',
        username: 'rival',
        rating: 1600,
        gamesUsed: 6,
        openingTree: [{ fen: START_FEN, san: 'Qh5', count: 2 }],
        lossTable: { opening: [0], middlegame: [], endgame: [] },
        generatedAt: new Date(),
      },
    });

    const move = await service.play('user_1', START_FEN, 'profile:rival');

    expect(stockfish.evaluate).toHaveBeenCalledTimes(1);
    expect(stockfish.evaluate.mock.calls[0][0]).toMatchObject({
      limitStrength: { elo: 1600 },
      multiPv: 5,
    });
    expect(move.san).toBe('e4');
  });

  it('uses the engine past the opening plies, near the sampled loss', async () => {
    const { service, stockfish } = makeService({
      profile: {
        key: 'rival',
        username: 'rival',
        rating: 1600,
        gamesUsed: 6,
        openingTree: [],
        // Zero loss makes the target the best score, so e4 (30) beats d4 (20).
        lossTable: { opening: [0], middlegame: [0], endgame: [0] },
        generatedAt: new Date(),
      },
    });
    jest.spyOn(Math, 'random').mockReturnValue(0);
    stockfish.evaluate.mockResolvedValue({
      depth: 10,
      bestMove: 'e7e5',
      lines: [
        { multipv: 1, cp: 30, move: 'e7e5' },
        { multipv: 2, cp: 20, move: 'c7c5' },
      ],
    });

    const move = await service.play('user_1', AFTER_E4_FEN, 'profile:rival');

    expect(stockfish.evaluate).toHaveBeenCalledTimes(1);
    expect(move.san).toBe('e5');
    expect(move.source).toBe('engine');
    jest.restoreAllMocks();
  });

  it('rejects an illegal FEN', async () => {
    const { service } = makeService({
      profile: {
        key: 'rival',
        username: 'rival',
        rating: 1600,
        gamesUsed: 6,
        openingTree: [],
        lossTable: { opening: [], middlegame: [], endgame: [] },
        generatedAt: new Date(),
      },
    });
    await expect(service.play('user_1', 'not-a-fen', 'profile:rival')).rejects.toThrow(
      /legal position/,
    );
  });
});

describe('PlayerProfileService.list', () => {
  it('returns picker rows with the profile prefix', async () => {
    const { service, prisma } = makeService();
    prisma.playerProfile.findMany.mockResolvedValue([
      {
        key: 'rival',
        username: 'Rival',
        rating: 1700,
        gamesUsed: 12,
        openingTree: [],
        lossTable: { opening: [], middlegame: [], endgame: [] },
        generatedAt: new Date(),
      },
    ]);

    const rows = await service.list('user_1');

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: 'profile:rival', label: 'Rival', rating: 1700 });
    expect(prisma.playerProfile.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'user_1' }, take: 20 }),
    );
  });
});
