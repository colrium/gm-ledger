import { BadRequestException, NotFoundException } from '@nestjs/common';
import { BotBuildService } from './bot-build.service';

const bot = {
  id: 'profile:rival',
  label: 'rival',
  rating: 1600,
  description: 'Plays like rival',
  editable: false,
  shared: true,
};

function makeService(result: unknown = null) {
  const build = jest
    .fn()
    .mockResolvedValue(
      result ?? {
        bot,
        queued: 5,
        imported: 5,
        platform: 'CHESS_COM',
        gamesUsed: 5,
      },
    );
  const events = {
    emitProgress: jest.fn(),
    emitComplete: jest.fn(),
    emitFailed: jest.fn(),
  };
  const service = new BotBuildService(
    { build } as never,
    events as never,
  );
  return { service, build, events };
}

/** Let the detached build run reach its first await and settle. */
function tick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe('BotBuildService', () => {
  it('returns a receipt and then the finished job', async () => {
    const { service, build } = makeService();

    const receipt = service.start('user_1', 'Rival');

    expect(receipt.jobId).toBeTruthy();
    expect(receipt.done).toBe(false);
    expect(receipt.stage).toBe('searching');
    expect(build).toHaveBeenCalledWith(
      'user_1',
      'Rival',
      expect.objectContaining({ awaitAnalyses: true }),
    );

    await tick();
    const finished = service.find('user_1', receipt.jobId);
    expect(finished).toMatchObject({
      stage: 'done',
      done: true,
      bot: expect.objectContaining({ id: 'profile:rival' }),
      imported: 5,
      platform: 'CHESS_COM',
      queued: 5,
    });
    expect(finished.message).toContain('shared');
  });

  it('joins a running build instead of importing twice', async () => {
    let release: (value: unknown) => void = () => undefined;
    const { service, build } = makeService();
    build.mockReturnValue(new Promise((resolve) => (release = resolve)));

    const first = service.start('user_1', 'rival');
    const second = service.start('user_1', 'rival');

    expect(second.jobId).toBe(first.jobId);
    expect(build).toHaveBeenCalledTimes(1);

    release({ bot, queued: 0, imported: 0, platform: null, gamesUsed: 6 });
    await tick();
  });

  it('streams each stage to the job room', async () => {
    const { service, build, events } = makeService();
    build.mockImplementation(
      async (
        _userId: string,
        _username: string,
        hooks: { stage?: (stage: string, message: string) => void },
      ) => {
        hooks.stage?.('importing', 'Importing 5 games');
        hooks.stage?.('analysing', 'Analysing 5 games');
        return {
          bot,
          queued: 5,
          imported: 5,
          platform: 'CHESS_COM',
          gamesUsed: 5,
        };
      },
    );

    const receipt = service.start('user_1', 'rival');
    await tick();

    const stages = events.emitProgress.mock.calls.map(
      (call) => (call[0] as { stage: string }).stage,
    );
    expect(stages).toContain('importing');
    expect(stages).toContain('analysing');
    expect(events.emitComplete).toHaveBeenCalledWith(
      expect.objectContaining({ jobId: receipt.jobId, done: true }),
    );
  });

  it('records a failure with the backend message', async () => {
    const { service, build, events } = makeService();
    build.mockRejectedValue(
      new BadRequestException('No games found for nobody on chess.com or Lichess'),
    );

    const receipt = service.start('user_1', 'nobody');
    await tick();

    const failed = service.find('user_1', receipt.jobId);
    expect(failed.stage).toBe('failed');
    expect(failed.error).toContain('No games found');
    expect(failed.done).toBe(true);
    expect(events.emitFailed).toHaveBeenCalledWith(
      expect.objectContaining({ jobId: receipt.jobId }),
    );
  });

  it('rejects an empty username before creating a job', () => {
    const { service } = makeService();
    expect(() => service.start('user_1', '  ')).toThrow(BadRequestException);
  });

  it('only exposes a job to the user who started it', async () => {
    const { service } = makeService();
    const receipt = service.start('user_1', 'rival');
    await tick();

    expect(() => service.find('user_2', receipt.jobId)).toThrow(
      NotFoundException,
    );
    expect(service.owns('user_1', receipt.jobId)).toBe(true);
    expect(service.owns('user_2', receipt.jobId)).toBe(false);
  });

  it('finds the latest build for a username across runs', async () => {
    const { service } = makeService();
    const first = service.start('user_1', 'rival');
    await tick();
    const second = service.start('user_1', 'rival');
    await tick();

    expect(service.latest('user_1', 'Rival').jobId).toBe(second.jobId);
    expect(service.latest('user_1', 'rival').jobId).not.toBe(first.jobId);
    expect(() => service.latest('user_1', 'other')).toThrow(NotFoundException);
  });
});
