import { RepertoireService } from './repertoire.service';
import type { PrismaService } from '../prisma/prisma.service';
import { positionKey } from '../common/position-key';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const PGN = '1. e4 e5 2. Nf3 Nc6';

function storedGame(id: string, result: string) {
  return {
    id,
    pgn: PGN,
    result,
    whiteUsername: 'anna',
    blackUsername: 'bob',
    playedAt: new Date('2026-11-01'),
    analysis: {
      moves: [
        {
          ply: 0,
          san: 'e4',
          fenBefore: START,
          bestMove: 'd2d4',
          playedUci: 'e2e4',
          centipawnLoss: 120,
          classification: 'MISTAKE',
          evalAfter: 0.2,
        },
      ],
    },
  };
}

function makeService(options: { existingCards?: { positionKey: string }[] } = {}) {
  const deleteMany = jest.fn().mockResolvedValue({ count: 1 });
  const createMany = jest.fn().mockResolvedValue({ count: 1 });
  const prisma = {
    platformAccount: {
      findMany: jest.fn().mockResolvedValue([{ username: 'anna' }]),
    },
    game: {
      findMany: jest
        .fn()
        .mockResolvedValue([
          storedGame('g1', 'WIN'),
          storedGame('g2', 'LOSS'),
          storedGame('g3', 'LOSS'),
        ]),
    },
    repertoireNode: {
      deleteMany,
      createMany,
      findMany: jest
        .fn()
        .mockResolvedValue([{ id: 'n1', color: 'w', fen: START }]),
    },
    reviewCard: {
      findMany: jest
        .fn()
        .mockResolvedValue(options.existingCards ?? []),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const service = new RepertoireService(prisma as unknown as PrismaService);
  return { service, prisma, deleteMany, createMany };
}

describe('RepertoireService.build', () => {
  it('replaces the stored nodes and queues one card per deviation', async () => {
    const { service, prisma, deleteMany, createMany } = makeService();

    const result = await service.build('user_1');

    expect(result).toEqual({
      games: 3,
      analyzed: 3,
      deviations: 1,
      nodes: 1,
      cards: 1,
    });
    expect(deleteMany).toHaveBeenCalledWith({ where: { userId: 'user_1' } });
    expect(createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [
          expect.objectContaining({
            userId: 'user_1',
            color: 'w',
            fen: START,
            san: 'd4',
            source: 'ENGINE',
          }),
        ],
      }),
    );
    expect(prisma.reviewCard.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skipDuplicates: true,
        data: [
          expect.objectContaining({
            userId: 'user_1',
            repertoireNodeId: 'n1',
            fenBefore: START,
            positionKey: positionKey(START),
            bestMove: 'd2d4',
          }),
        ],
      }),
    );
  });

  it('keeps an existing card for the same position instead of duplicating it', async () => {
    const { service } = makeService({
      existingCards: [{ positionKey: positionKey(START) }],
    });

    const result = await service.build('user_1');

    expect(result.cards).toBe(0);
    expect(result.deviations).toBe(1);
  });

  it('writes nothing when no deviation repeats three times', async () => {
    const { service, prisma } = makeService();
    prisma.game.findMany.mockResolvedValue([storedGame('g1', 'WIN')]);

    const result = await service.build('user_1');

    expect(result).toMatchObject({ deviations: 0, nodes: 1, cards: 0 });
    expect(prisma.reviewCard.createMany).not.toHaveBeenCalled();
  });
});

describe('RepertoireService.report', () => {
  it('returns the archive report plus the stored nodes', async () => {
    const { service } = makeService();
    const report = await service.report('user_1');

    expect(report.built).toBe(true);
    expect(report.trained).toHaveLength(1);
    expect(report.deviations).toHaveLength(1);
    expect(report.nodes.length).toBeGreaterThan(0);
  });

  it('reports not built when the player has no stored nodes', async () => {
    const { service, prisma } = makeService();
    prisma.repertoireNode.findMany.mockResolvedValue([]);

    const report = await service.report('user_1');

    expect(report.built).toBe(false);
    expect(report.trained).toEqual([]);
  });
});
