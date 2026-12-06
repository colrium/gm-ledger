import { Injectable, Logger } from '@nestjs/common';
import { AnalysisCancelledError } from '../common/analysis-cancelled.error';

/**
 * In-process FIFO queue for game-analysis jobs.
 *
 * Choice: no Redis/BullMQ for now. The API runs as a single replica and
 * analysis jobs are CPU/engine-bound (the Stockfish pool already caps
 * concurrency), so an in-process queue with per-game coalescing is enough.
 * If we scale horizontally or need durable retries, replace this service
 * with a BullMQ-backed implementation behind the same `enqueue` API.
 *
 * Every job receives an AbortSignal. `cancel(key)` aborts it: a waiting job
 * leaves the queue without running, and a running job stops at its next
 * boundary (the engine checks between plies, so it lands within one position
 * search rather than at the end of the game).
 */
@Injectable()
export class AnalysisQueueService {
  private readonly logger = new Logger(AnalysisQueueService.name);
  /** In-flight jobs keyed by gameId — repeat runs coalesce onto one job. */
  private readonly inFlight = new Map<string, Promise<unknown>>();
  /** Abort handle per in-flight job (present while queued or running). */
  private readonly controllers = new Map<string, AbortController>();
  private waiting: Array<() => void> = [];
  private running = 0;
  /** Max concurrent analysis jobs (engine pool is the real bottleneck). */
  private readonly concurrency = 1;

  async enqueue<T>(
    key: string,
    job: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    const existing = this.inFlight.get(key) as Promise<T> | undefined;
    if (existing) {
      this.logger.log(`Coalescing duplicate analysis job for game ${key}`);
      return existing;
    }
    const controller = new AbortController();
    this.controllers.set(key, controller);
    const promise = this.run(key, controller.signal, job);
    this.inFlight.set(key, promise);
    try {
      return await promise;
    } finally {
      if (this.inFlight.get(key) === promise) this.inFlight.delete(key);
      if (this.controllers.get(key) === controller) {
        this.controllers.delete(key);
      }
    }
  }

  /**
   * Ask the run for `key` to stop. Returns false when nothing is in flight,
   * which lets the HTTP layer answer honestly instead of pretending.
   */
  cancel(key: string): boolean {
    const controller = this.controllers.get(key);
    if (!controller) return false;
    this.logger.log(`Cancelling analysis job for game ${key}`);
    controller.abort();
    return true;
  }

  queued(): number {
    return this.waiting.length;
  }

  private async run<T>(
    key: string,
    signal: AbortSignal,
    job: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    if (this.running >= this.concurrency) {
      this.logger.log(`Queueing analysis job for game ${key} (${this.waiting.length + 1} waiting)`);
      await new Promise<void>((resolve) => {
        const wake = () => {
          signal.removeEventListener('abort', onAbort);
          resolve();
        };
        const onAbort = () => {
          // Leave the slot queue entirely, so the aborted waiter cannot eat
          // the wake-up that belongs to the next job.
          const index = this.waiting.indexOf(wake);
          if (index >= 0) this.waiting.splice(index, 1);
          resolve();
        };
        this.waiting.push(wake);
        signal.addEventListener('abort', onAbort, { once: true });
      });
    }
    if (signal.aborted) throw new AnalysisCancelledError();

    this.running++;
    const started = Date.now();
    this.logger.log(`Starting analysis job for game ${key}`);
    try {
      const result = await job(signal);
      this.logger.log(
        `Finished analysis job for game ${key} in ${Date.now() - started}ms`,
      );
      return result;
    } catch (err) {
      if (err instanceof AnalysisCancelledError) {
        this.logger.log(
          `Analysis job for game ${key} cancelled after ${Date.now() - started}ms`,
        );
      } else {
        this.logger.warn(
          `Analysis job for game ${key} failed after ${Date.now() - started}ms: ${(err as Error).message}`,
        );
      }
      throw err;
    } finally {
      this.running--;
      this.waiting.shift()?.();
    }
  }
}
