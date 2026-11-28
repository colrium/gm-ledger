import { ForbiddenException } from '@nestjs/common';
import { AnalysisService } from './analysis.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { EngineService } from '../engine/engine.service';
import type { EngineGateway } from '../engine/engine.gateway';
import type { GamesService } from '../games/games.service';
import type { AnalysisQueueService } from './analysis-queue.service';

const ACCOUNT = {
  id: 'acc_1',
  userId: 'user_1',
  platform: 'LICHESS',
  username: 'anna',
  externalId: '42',
  lichessToken: 'lip_secret',
  lastSyncAt: null,
  lastSyncExternalId: null,
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-01'),
};

function analysisRow(status = 'COMPLETED') {
  return {
    id: 'an_1',
    gameId: 'game_1',
    status,
    depth: 16,
    moves: [],
    game: { id: 'game_1', pgn: '1. e4 *', account: ACCOUNT },
  };
}

function makeService(row: unknown = analysisRow()) {
  const prisma = {
    gameAnalysis: { findUnique: jest.fn().mockResolvedValue(row) },
  };
  return new AnalysisService(
    prisma as unknown as PrismaService,
    {} as unknown as EngineService,
    {} as unknown as GamesService,
    {} as unknown as AnalysisQueueService,
    {} as unknown as EngineGateway,
  );
}

describe('AnalysisService.run (failure path)', () => {
  it('drops the previous run\'s rows and aggregates when a re-run fails', async () => {
    const update = jest.fn().mockReturnValue('update-op');
    const deleteMany = jest.fn().mockReturnValue('delete-op');
    const transaction = jest.fn().mockResolvedValue([]);
    const prisma = {
      gameAnalysis: {
        findUnique: jest.fn().mockResolvedValue({ id: 'an_1', gameId: 'game_1' }),
        update,
      },
      moveAnalysis: { deleteMany },
      $transaction: transaction,
    };
    const games = {
      findOne: jest.fn().mockResolvedValue({
        id: 'game_1',
        pgn: '1. e4 *',
        account: ACCOUNT,
      }),
      sanMoves: jest.fn().mockReturnValue(['e4']),
    };
    const engine = {
      analyseSanMoves: jest.fn().mockRejectedValue(new Error('engine died')),
    };
    const queue = { enqueue: (_id: string, job: () => unknown) => job() };
    const service = new AnalysisService(
      prisma as unknown as PrismaService,
      engine as unknown as EngineService,
      games as unknown as GamesService,
      queue as unknown as AnalysisQueueService,
      {} as unknown as EngineGateway,
    );

    await expect(service.run('game_1', 16, 'user_1')).rejects.toThrow(
      'engine died',
    );

    expect(deleteMany).toHaveBeenCalledWith({ where: { analysisId: 'an_1' } });
    expect(transaction).toHaveBeenCalled();
    const failed = update.mock.calls
      .map((call) => call[0] as { data: Record<string, unknown> })
      .find((call) => call.data.status === 'FAILED');
    expect(failed?.data).toMatchObject({
      status: 'FAILED',
      accuracyWhite: null,
      accuracyBlack: null,
      blunderCount: 0,
      completedAt: null,
    });
  });
});

describe('AnalysisService.findOne (response shape)', () => {
  it('never returns the linked account token', async () => {
    const analysis = await makeService().findOne('game_1', 'user_1');
    expect(analysis.game.account).not.toHaveProperty('lichessToken');
    expect(analysis.game.account.username).toBe('anna');
    expect(analysis.moves).toEqual([]);
  });

  it('still rejects analysis for another user', async () => {
    await expect(makeService().findOne('game_1', 'user_2')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
