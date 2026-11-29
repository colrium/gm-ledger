import { ForbiddenException } from '@nestjs/common';
import { GamesService } from './games.service';
import type { PrismaService } from '../prisma/prisma.service';

const ACCOUNT = {
  id: 'acc_1',
  userId: 'user_1',
  platform: 'LICHESS' as const,
  username: 'anna',
  externalId: '42',
  lichessToken: 'lip_secret',
  lastSyncAt: null,
  lastSyncExternalId: null,
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-01'),
};

const GAME = {
  id: 'game_1',
  pgn: '[Event "x"]\n\n1. e4 *',
  account: ACCOUNT,
  analysis: null,
};

function makeService(row: unknown = GAME) {
  const prisma = {
    game: { findUnique: jest.fn().mockResolvedValue(row) },
  };
  return new GamesService(prisma as unknown as PrismaService);
}

describe('GamesService.list (analysis state)', () => {
  it('reports each game\'s run state, not just completed analyses', async () => {
    const prisma = {
      game: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'g1',
            playedAt: new Date('2026-11-01'),
            createdAt: new Date('2026-11-01'),
            analysis: {
              status: 'COMPLETED',
              accuracyWhite: 90,
              accuracyBlack: 80,
            },
          },
          {
            id: 'g2',
            playedAt: new Date('2026-10-01'),
            createdAt: new Date('2026-10-01'),
            analysis: { status: 'RUNNING', accuracyWhite: null, accuracyBlack: null },
          },
          {
            id: 'g3',
            playedAt: new Date('2026-09-01'),
            createdAt: new Date('2026-09-01'),
            analysis: null,
          },
        ]),
      },
    };
    const service = new GamesService(prisma as unknown as PrismaService);

    const page = await service.list('acc_1');

    expect(page.data[0]).toMatchObject({
      hasAnalysis: true,
      analysisStatus: 'COMPLETED',
      accuracyWhite: 90,
    });
    expect(page.data[1]).toMatchObject({
      hasAnalysis: false,
      analysisStatus: 'RUNNING',
    });
    expect(page.data[2]).toMatchObject({
      hasAnalysis: false,
      analysisStatus: null,
    });
  });
});

describe('GamesService.findOne (response shape)', () => {
  it('never returns the linked account token', async () => {
    const game = await makeService().findOne('game_1', 'user_1');
    expect(game.account).not.toHaveProperty('lichessToken');
    expect(game.account.username).toBe('anna');
    expect(game.id).toBe('game_1');
  });

  it('still rejects a game owned by another user', async () => {
    await expect(makeService().findOne('game_1', 'user_2')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
