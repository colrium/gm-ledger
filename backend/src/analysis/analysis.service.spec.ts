import { ForbiddenException } from '@nestjs/common';
import { AnalysisService } from './analysis.service';
import { AnalysisCancelledError } from '../common/analysis-cancelled.error';
import type { PrismaService } from '../prisma/prisma.service';
import type { EngineService } from '../engine/engine.service';
import type { AnalysisEventsService } from '../analysis/analysis-events.service';
import type { GamesService } from '../games/games.service';
import type { AnalysisQueueService } from './analysis-queue.service';
import type { ProgressService } from '../progress/progress.service';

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
    {} as unknown as AnalysisEventsService,
    {} as unknown as ProgressService,
  );
}

describe('AnalysisService.run (failure path)', () => {
  function failingRun(error: Error) {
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
      analyseSanMoves: jest.fn().mockRejectedValue(error),
    };
    const queue = { enqueue: (_id: string, job: () => unknown) => job() };
    const service = new AnalysisService(
      prisma as unknown as PrismaService,
      engine as unknown as EngineService,
      games as unknown as GamesService,
      queue as unknown as AnalysisQueueService,
      {
        emitQueued: jest.fn(),
        emitRunning: jest.fn(),
        emitProgress: jest.fn(),
        emitComplete: jest.fn(),
        emitFailed: jest.fn(),
        emitCancelled: jest.fn(),
      } as unknown as AnalysisEventsService,
      { snapshotAfterChange: jest.fn() } as unknown as ProgressService,
    );
    return { service, update, deleteMany, transaction };
  }

  function statusWritten(
    update: jest.Mock,
    status: string,
  ): Record<string, unknown> | undefined {
    return update.mock.calls
      .map((call) => call[0] as { data: Record<string, unknown> })
      .find((call) => call.data.status === status)?.data;
  }

  it('drops the previous run\'s rows and aggregates when a re-run fails', async () => {
    const { service, update, deleteMany, transaction } = failingRun(
      new Error('engine died'),
    );

    await expect(service.run('game_1', 16, 'user_1')).rejects.toThrow(
      'engine died',
    );

    expect(deleteMany).toHaveBeenCalledWith({ where: { analysisId: 'an_1' } });
    expect(transaction).toHaveBeenCalled();
    expect(statusWritten(update, 'FAILED')).toMatchObject({
      status: 'FAILED',
      accuracyWhite: null,
      accuracyBlack: null,
      blunderCount: 0,
      completedAt: null,
    });
  });

  it('records a deliberate cancel as CANCELLED, not FAILED', async () => {
    const { service, update } = failingRun(new AnalysisCancelledError());

    await expect(service.run('game_1', 16, 'user_1')).rejects.toBeInstanceOf(
      AnalysisCancelledError,
    );

    expect(statusWritten(update, 'CANCELLED')).toMatchObject({
      status: 'CANCELLED',
      accuracyWhite: null,
      completedAt: null,
    });
    expect(statusWritten(update, 'FAILED')).toBeUndefined();
  });
});

describe('AnalysisService.start (async queue contract)', () => {
  function serviceWith(row: Record<string, unknown> | null) {
    const update = jest.fn().mockResolvedValue({
      ...(row ?? {}),
      status: 'PENDING',
    });
    const create = jest.fn().mockResolvedValue({ id: 'an_new', status: 'PENDING' });
    const enqueue = jest.fn().mockResolvedValue(undefined);
    const deleteMany = jest.fn().mockResolvedValue({ count: 0 });
    const tx = {
      gameAnalysis: { findUnique: jest.fn().mockResolvedValue(row), update, create },
      moveAnalysis: { deleteMany },
    };
    const prisma = {
      ...tx,
      // The re-queue path clears old rows and updates the row atomically.
      $transaction: jest.fn((fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
    };
    const games = {
      findOne: jest
        .fn()
        .mockResolvedValue({ id: 'game_1', pgn: '1. e4 *', account: ACCOUNT }),
      sanMoves: jest.fn().mockReturnValue(['e4']),
    };
    const service = new AnalysisService(
      prisma as unknown as PrismaService,
      {} as unknown as EngineService,
      games as unknown as GamesService,
      { enqueue } as unknown as AnalysisQueueService,
      {
        emitQueued: jest.fn(),
        emitRunning: jest.fn(),
        emitProgress: jest.fn(),
        emitComplete: jest.fn(),
        emitFailed: jest.fn(),
        emitCancelled: jest.fn(),
      } as unknown as AnalysisEventsService,
      { snapshotAfterChange: jest.fn() } as unknown as ProgressService,
    );
    return { service, enqueue, update, create, deleteMany };
  }

  it('answers immediately and starts the job in the background', async () => {
    const { service, enqueue, create } = serviceWith(null);

    const row = await service.start('game_1', 16, 'user_1');

    expect(row).toMatchObject({ status: 'PENDING' });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ gameId: 'game_1', status: 'PENDING' }),
      }),
    );
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue.mock.calls[0][0]).toBe('game_1');
  });

  it('returns an in-flight row without queuing a second job', async () => {
    const { service, enqueue, update } = serviceWith({
      ...analysisRow('RUNNING'),
      updatedAt: new Date(),
    });

    const row = await service.start('game_1', 16, 'user_1');

    expect(row.status).toBe('RUNNING');
    expect(update).not.toHaveBeenCalled();
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('re-queues a completed run and clears its old numbers and move rows', async () => {
    const { service, enqueue, update, deleteMany } = serviceWith({
      ...analysisRow('COMPLETED'),
      updatedAt: new Date(),
      accuracyWhite: 80,
    });

    await service.start('game_1', 16, 'user_1');

    // A PENDING row must not still serve the previous run's move rows.
    expect(deleteMany).toHaveBeenCalledWith({ where: { analysisId: 'an_1' } });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'PENDING',
          accuracyWhite: null,
          completedAt: null,
        }),
      }),
    );
    expect(enqueue).toHaveBeenCalledTimes(1);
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

describe('AnalysisService.findOne (stale runs)', () => {
  function serviceWith(row: Record<string, unknown>) {
    const update = jest.fn().mockResolvedValue({
      ...row,
      status: 'FAILED',
      accuracyWhite: null,
      completedAt: null,
    });
    const prisma = {
      gameAnalysis: { findUnique: jest.fn().mockResolvedValue(row), update },
    };
    const service = new AnalysisService(
      prisma as unknown as PrismaService,
      {} as unknown as EngineService,
      {} as unknown as GamesService,
      {} as unknown as AnalysisQueueService,
      {
        emitQueued: jest.fn(),
        emitRunning: jest.fn(),
        emitProgress: jest.fn(),
        emitComplete: jest.fn(),
        emitFailed: jest.fn(),
        emitCancelled: jest.fn(),
      } as unknown as AnalysisEventsService,
      { snapshotAfterChange: jest.fn() } as unknown as ProgressService,
    );
    return { service, update };
  }

  it('fails a RUNNING row whose owning process is gone', async () => {
    const row = {
      ...analysisRow('RUNNING'),
      completedAt: null,
      updatedAt: new Date(Date.now() - 60 * 60_000),
    };
    const { service, update } = serviceWith(row);

    const result = await service.findOne('game_1', 'user_1');

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'an_1' },
        data: expect.objectContaining({ status: 'FAILED', completedAt: null }),
      }),
    );
    expect(result.status).toBe('FAILED');
  });

  it('leaves a fresh RUNNING row running', async () => {
    const row = {
      ...analysisRow('RUNNING'),
      completedAt: null,
      updatedAt: new Date(),
    };
    const { service, update } = serviceWith(row);

    const result = await service.findOne('game_1', 'user_1');

    expect(update).not.toHaveBeenCalled();
    expect(result.status).toBe('RUNNING');
  });
});

describe('AnalysisService.run (snapshot after completion)', () => {
  it('records a progress snapshot only for a run over the owner archive', async () => {
    const tx = {
      moveAnalysis: {
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      gameAnalysis: {
        update: jest.fn().mockResolvedValue({ id: 'an_1', status: 'COMPLETED' }),
      },
    };
    const prisma = {
      gameAnalysis: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'an_1', gameId: 'game_1' }),
        update: jest.fn().mockResolvedValue({ id: 'an_1', status: 'RUNNING' }),
      },
      moveAnalysis: { deleteMany: jest.fn() },
      $transaction: jest.fn((arg: unknown) =>
        typeof arg === 'function'
          ? (arg as (t: typeof tx) => Promise<unknown>)(tx)
          : Promise.all(arg as Promise<unknown>[]),
      ),
    };
    const engine = {
      analyseSanMoves: jest.fn().mockResolvedValue({
        moves: [],
        engineVersion: 'Stockfish test',
        accuracyWhite: 90,
        accuracyBlack: 80,
        blunderCount: 0,
        mistakeCount: 0,
        inaccuracyCount: 0,
      }),
    };
    const playedAt = new Date('2026-11-28T18:42:00.000Z');
    const games = {
      findOne: jest.fn().mockResolvedValue({
        id: 'game_1',
        pgn: '1. e4 *',
        playedAt,
        account: ACCOUNT,
      }),
      sanMoves: jest.fn().mockReturnValue(['e4']),
    };
    const snapshotAfterChange = jest.fn().mockResolvedValue(undefined);
    const service = new AnalysisService(
      prisma as unknown as PrismaService,
      engine as unknown as EngineService,
      games as unknown as GamesService,
      {
        enqueue: (_id: string, job: () => unknown) => job(),
      } as unknown as AnalysisQueueService,
      {
        emitQueued: jest.fn(),
        emitRunning: jest.fn(),
        emitProgress: jest.fn(),
        emitComplete: jest.fn(),
        emitFailed: jest.fn(),
        emitCancelled: jest.fn(),
      } as unknown as AnalysisEventsService,
      { snapshotAfterChange } as unknown as ProgressService,
    );

    await service.run('game_1', 16, 'user_1');

    // The analysed game's day lets the rollup rebuild one row instead of all.
    expect(snapshotAfterChange).toHaveBeenCalledWith('user_1', playedAt);

    // A bot build reads a rival's public games from the bot archive: those
    // games are not the player's day and must not move their progress row.
    snapshotAfterChange.mockClear();
    await service.run('game_1', 16, 'user_1', 'BOT');
    expect(snapshotAfterChange).not.toHaveBeenCalled();
  });
});
