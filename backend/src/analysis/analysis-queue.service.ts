import { Injectable, Logger } from '@nestjs/common';

/**
 * In-process FIFO queue for game-analysis jobs.
 *
 * Choice: no Redis/BullMQ for now. The API runs as a single replica and
 * analysis jobs are CPU/engine-bound (the Stockfish pool already caps
 * concurrency), so an in-process queue with per-game coalescing is enough.
 * If we scale horizontally or need durable retries, replace this service
 * with a BullMQ-backed implementation behind the same `enqueue` API.
 */
@Injectable()
export class AnalysisQueueService {
  private readonly logger = new Logger(AnalysisQueueService.name);
  /** In-flight jobs keyed by gameId — repeat runs coalesce onto one job. */
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private readonly waiting: Array<() => void> = [];
  private running = 0;
  /** Max concurrent analysis jobs (engine pool is the real bottleneck). */
  private readonly concurrency = 1;

  async enqueue<T>(key: string, job: () => Promise<T>): Promise<T> {
    const existing = this.inFlight.get(key) as Promise<T> | undefined;
    if (existing) {
      this.logger.log(`Coalescing duplicate analysis job for game ${key}`);
      return existing;
    }
    const promise = this.run(key, job);
    this.inFlight.set(key, promise);
    try {
      return await promise;
    } finally {
      if (this.inFlight.get(key) === promise) this.inFlight.delete(key);
    }
  }

  queued(): number {
    return this.waiting.length;
  }

  private async run<T>(key: string, job: () => Promise<T>): Promise<T> {
    if (this.running >= this.concurrency) {
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    }
    this.running++;
    try {
      return await job();
    } finally {
      this.running--;
      this.waiting.shift()?.();
    }
  }
}
