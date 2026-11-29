import { AnalysisQueueService } from './analysis-queue.service';
import { AnalysisCancelledError } from '../common/analysis-cancelled.error';

const tick = () => new Promise((r) => setTimeout(r, 5));

describe('AnalysisQueueService', () => {
  it('serializes concurrent jobs', async () => {
    const queue = new AnalysisQueueService();
    const order: string[] = [];
    await Promise.all([
      queue.enqueue('a', async () => {
        order.push('a-start');
        await tick();
        order.push('a-end');
      }),
      queue.enqueue('b', async () => {
        order.push('b-start');
        await tick();
        order.push('b-end');
      }),
    ]);
    expect(order).toEqual(['a-start', 'a-end', 'b-start', 'b-end']);
    expect(queue.queued()).toBe(0);
  });

  it('coalesces duplicate jobs for the same game', async () => {
    const queue = new AnalysisQueueService();
    let runs = 0;
    const job = async () => {
      runs++;
      await tick();
      return 'done';
    };
    const [r1, r2] = await Promise.all([
      queue.enqueue('game-1', job),
      queue.enqueue('game-1', job),
    ]);
    expect(r1).toBe('done');
    expect(r2).toBe('done');
    expect(runs).toBe(1);
  });

  it('propagates job errors and keeps serving', async () => {
    const queue = new AnalysisQueueService();
    await expect(
      queue.enqueue('bad', async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    await expect(queue.enqueue('good', async () => 42)).resolves.toBe(42);
  });

  it('cancels a running job through its signal and keeps serving', async () => {
    const queue = new AnalysisQueueService();
    const running = queue.enqueue('a', async (signal) => {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, 1_000);
        signal.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new AnalysisCancelledError());
        });
      });
      return 'finished';
    });
    await tick();

    expect(queue.cancel('a')).toBe(true);
    await expect(running).rejects.toBeInstanceOf(AnalysisCancelledError);
    await expect(queue.enqueue('b', async () => 'b-done')).resolves.toBe(
      'b-done',
    );
  });

  it('removes a cancelled waiting job without running it or stalling the queue', async () => {
    const queue = new AnalysisQueueService();
    let release!: () => void;
    const first = queue.enqueue(
      'a',
      () => new Promise<void>((resolve) => (release = resolve)),
    );
    let bRan = false;
    const second = queue.enqueue('b', async () => {
      bRan = true;
    });
    await tick();

    expect(queue.cancel('b')).toBe(true);
    await expect(second).rejects.toBeInstanceOf(AnalysisCancelledError);

    release();
    await first;
    await expect(queue.enqueue('c', async () => 'c-done')).resolves.toBe(
      'c-done',
    );
    expect(bRan).toBe(false);
  });

  it('reports false when there is nothing to cancel', () => {
    const queue = new AnalysisQueueService();
    expect(queue.cancel('missing')).toBe(false);
  });
});
