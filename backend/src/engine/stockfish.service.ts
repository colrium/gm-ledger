import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import { appConfig } from '../config/app.config';

export interface EngineEvaluation {
  depth: number;
  cp?: number; // centipawns, from the side-to-move's perspective
  mate?: number; // mate distance in moves (positive = side to move mates)
  bestMove?: string; // UCI, e.g. "e2e4"
  pv?: string[]; // principal variation in UCI
}

export interface AnalysisRequest {
  fen: string;
  depth?: number;
  movetime?: number;
  multiPv?: number;
}

interface QueuedJob {
  request: AnalysisRequest;
  resolve: (value: EngineEvaluation) => void;
  reject: (reason?: Error) => void;
}

/**
 * Manages a pool of Stockfish processes (UCI). Each worker handles one
 * analysis at a time; requests are queued in FIFO order.
 *
 * Workers perform a `uci` / `isready` handshake before serving jobs and are
 * respawned automatically if the underlying process crashes.
 */
@Injectable()
export class StockfishService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(StockfishService.name);
  private readonly workers: EngineWorker[] = [];
  private readonly queue: QueuedJob[] = [];
  private stopped = false;

  private readonly depth: number;
  private readonly hashMb: number;
  private readonly threads: number;
  private readonly poolSize: number;
  private readonly stockfishPath: string;

  constructor(
    @Inject(appConfig.KEY)
    config: ConfigType<typeof appConfig>,
  ) {
    this.depth = config.engineDepth;
    this.hashMb = config.engineHashMb;
    this.threads = config.engineThreads;
    this.poolSize = config.enginePoolSize;
    this.stockfishPath = config.stockfishPath;
  }

  async onModuleInit() {
    for (let i = 0; i < this.poolSize; i++) {
      try {
        const worker = new EngineWorker(
          this.stockfishPath,
          i,
          this.logger,
          {
            hashMb: this.hashMb,
            threads: this.threads,
            onCrash: (id, err) => this.handleCrash(id, err),
          },
        );
        this.workers.push(worker);
        // The UCI handshake is async; re-pump once ready so jobs queued
        // before readyok are not stranded (pump() runs once per evaluate()).
        void worker.whenReady().then(() => this.pump());
      } catch (err) {
        this.logger.error(
          `Failed to start Stockfish worker ${i}: ${(err as Error).message}`,
        );
      }
    }
    if (this.workers.length === 0) {
      this.logger.warn(
        'No Stockfish workers started — analysis requests will fail. ' +
          'Install stockfish or set STOCKFISH_PATH.',
      );
    }
    // Gate boot on each worker's UCI handshake (uciok + readyok) so the pool
    // is genuinely ready to serve the very first request; a dead/broken
    // binary degrades to a warning instead of hanging boot.
    await Promise.allSettled(
      this.workers.map((w) => w.whenReady(10_000)),
    );
    const readyCount = this.workers.filter((w) => w.ready).length;
    if (readyCount < this.workers.length) {
      this.logger.warn(
        `Only ${readyCount}/${this.workers.length} Stockfish workers ready — ` +
          'check STOCKFISH_PATH and binary permissions.',
      );
    }
  }

  async onModuleDestroy() {
    this.stopped = true;
    for (const worker of this.workers) {
      worker.stop();
    }
  }

  /** Evaluate a position to the requested depth. */
  async evaluate(request: AnalysisRequest): Promise<EngineEvaluation> {
    if (this.workers.length === 0) {
      throw new Error('Stockfish engine is not available');
    }

    const promise = new Promise<EngineEvaluation>((resolve, reject) => {
      this.queue.push({ request, resolve, reject });
      this.pump();
    });
    return promise;
  }

  /** Pool status for health checks and diagnostics. */
  getStatus(): { workers: number; busy: number; queued: number } {
    return {
      workers: this.workers.length,
      busy: this.workers.filter((w) => w.busy).length,
      queued: this.queue.length,
    };
  }

  private pump() {
    if (this.queue.length === 0 || this.stopped) return;

    const worker = this.workers.find((w) => !w.busy && w.ready);
    if (!worker) {
      // Workers exist but are still handshaking (or all busy). Poking the
      // handshake waiter guarantees a pump retry the moment a worker turns
      // ready; `analyse().finally(pump)` covers busy→idle transitions.
      this.workers.find((w) => !w.busy)?.whenReady().then(() => this.pump());
      return;
    }

    const job = this.queue.shift()!;
    const depth = job.request.depth ?? this.depth;

    worker
      .analyse(
        job.request.fen,
        depth,
        job.request.movetime,
        job.request.multiPv ?? 1,
      )
      .then(job.resolve)
      .catch(job.reject)
      .finally(() => this.pump());
  }

  /** Respawn a crashed worker so the pool self-heals. */
  private handleCrash(id: number, err: Error) {
    if (this.stopped) return;
    this.logger.warn(`Respawning Stockfish worker #${id}: ${err.message}`);
    const crashed = this.workers.find((w) => w.id === id);
    const replacement = new EngineWorker(
      this.stockfishPath,
      id,
      this.logger,
      {
        hashMb: this.hashMb,
        threads: this.threads,
        onCrash: (wid, werr) => this.handleCrash(wid, werr),
      },
    );
    if (crashed) {
      const idx = this.workers.indexOf(crashed);
      this.workers[idx] = replacement;
    } else {
      this.workers.push(replacement);
    }
    // A fresh (or newly idle) worker may be able to serve queued jobs.
    replacement.whenReady().then(() => this.pump());
  }
}

interface WorkerOptions {
  hashMb?: number;
  threads?: number;
  onCrash?: (id: number, err: Error) => void;
}

/** One UCI Stockfish process with handshake + crash detection. */
class EngineWorker {
  busy = false;
  ready = false;
  private proc: ChildProcessWithoutNullStreams;
  private stopped = false;
  private readyWaiters: (() => void)[] = [];
  private current: {
    onLine: (line: string) => void;
    reject: (err: Error) => void;
  } | null = null;

  constructor(
    private readonly path: string,
    readonly id: number,
    private readonly logger: Logger,
    private readonly options: WorkerOptions = {},
  ) {
    this.proc = this.spawn();
  }

  private spawn(): ChildProcessWithoutNullStreams {
    const proc = spawn(this.path);
    proc.on('error', (err) => this.fail(err));
    proc.on('exit', (code, signal) => {
      if (!this.stopped) {
        this.fail(
          new Error(`Stockfish #${this.id} exited (code=${code} signal=${signal})`),
        );
      }
    });
    let sawUciOk = false;
    proc.stdout.on('data', (chunk: Buffer) => {
      for (const raw of chunk.toString().split('\n')) {
        const line = raw.trim();
        if (!line) continue;
        if (!this.ready) {
          if (line === 'uciok') sawUciOk = true;
          if (line === 'readyok' && sawUciOk) {
            this.ready = true;
            const waiters = this.readyWaiters.splice(0);
            waiters.forEach((w) => w());
          }
          continue;
        }
        this.current?.onLine(line);
      }
    });
    this.send(proc, 'uci');
    this.send(proc, `setoption name Hash value ${this.options.hashMb ?? 256}`);
    this.send(proc, `setoption name Threads value ${this.options.threads ?? 2}`);
    this.send(proc, 'isready');
    return proc;
  }

  /**
   * Resolves once the UCI handshake finishes. With `timeoutMs` the promise
   * also resolves (without marking the worker ready) after that many ms —
   * callers must re-check `ready`. Without it, waits for the real handshake.
   */
  whenReady(timeoutMs?: number): Promise<void> {
    if (this.ready) return Promise.resolve();
    return new Promise((resolve) => {
      const waiter = () => {
        if (timer) clearTimeout(timer);
        resolve();
      };
      let timer: ReturnType<typeof setTimeout> | undefined;
      if (timeoutMs !== undefined) {
        timer = setTimeout(() => {
          this.readyWaiters = this.readyWaiters.filter((w) => w !== waiter);
          resolve();
        }, timeoutMs);
        timer.unref?.();
      }
      this.readyWaiters.push(waiter);
    });
  }

  send(proc: ChildProcessWithoutNullStreams, command: string) {
    proc.stdin.write(command + '\n');
  }

  stop() {
    this.stopped = true;
    try {
      this.proc.stdin.write('quit\n');
    } catch {
      // already dead — nothing to do
    }
    this.proc.kill();
  }

  analyse(
    fen: string,
    depth: number,
    movetime?: number,
    multiPv = 1,
  ): Promise<EngineEvaluation> {
    return new Promise((resolve, reject) => {
      const fail = (err: Error) => {
        cleanup();
        this.busy = false;
        reject(err);
      };
      const cleanup = () => {
        clearTimeout(stopTimer);
        clearTimeout(hardTimer);
        this.current = null;
      };

      this.busy = true;
      const result: EngineEvaluation = { depth: 0 };
      let bestMove: string | undefined;

      const onLine = (line: string) => {
        if (line.startsWith('bestmove')) {
          // "bestmove e2e4 [ponder e7e5]" — ponder is optional.
          const match = /^bestmove\s+(\S+)/.exec(line);
          bestMove = match?.[1] === '(none)' ? undefined : match?.[1];
          cleanup();
          this.busy = false;
          void this.resetOptions().then(() => {
            resolve({ ...result, bestMove });
          });
          return;
        }
        // "info depth .. score cp X / score mate Y [.. pv ...]"
        // MultiPV lines carry "multipv N" — keep only the PV1 (best) line.
        const info = /^info\s+depth\s+(\d+)\s+(?:.*?\bmultipv\s+(\d+)\s+)?score\s+(cp|mate)\s+(-?\d+)(?:.*?pv\s+(.+))?/.exec(
          line,
        );
        if (!info) return;
        if (info[2] && Number(info[2]) !== 1) return;
        result.depth = Number(info[1]);
        if (info[3] === 'cp') {
          result.cp = Number(info[4]);
          delete result.mate;
        } else {
          result.mate = Number(info[4]);
          delete result.cp;
        }
        if (info[5]) result.pv = info[5].trim().split(/\s+/);
      };

      this.current = { onLine, reject: fail };

      // Ask the engine to stop if it overruns its budget, then reject hard.
      const stopTimer = setTimeout(
        () => {
          try {
            this.proc.stdin.write('stop\n');
          } catch {
            // process may already be gone; hard timer handles rejection
          }
        },
        (movetime ?? 0) + (depth >= 20 ? 30_000 : 15_000),
      );
      const hardTimer = setTimeout(() => {
        fail(new Error('Stockfish analysis timed out'));
      }, 120_000);
      // Don't keep the process alive just for these timers.
      stopTimer.unref?.();
      hardTimer.unref?.();

      const startSearch = () => {
        try {
          this.proc.stdin.write(`setoption name MultiPV value ${multiPv}\n`);
          this.proc.stdin.write(`position fen ${fen}\n`);
          this.proc.stdin.write(
            movetime ? `go movetime ${movetime}\n` : `go depth ${depth}\n`,
          );
        } catch (err) {
          fail(err as Error);
        }
      };

      if (this.ready) startSearch();
      else void this.whenReady().then(startSearch);
    });
  }

  /** Restore single-PV mode after a MultiPV search. */
  private async resetOptions(): Promise<void> {
    try {
      this.proc.stdin.write('setoption name MultiPV value 1\n');
    } catch {
      // best-effort; a dead process triggers crash recovery elsewhere
    }
  }

  private fail(err: Error) {
    this.ready = false;
    this.current?.reject(err);
    this.current = null;
    this.busy = false;
    const waiters = this.readyWaiters.splice(0);
    waiters.forEach((w) => w());
    this.options.onCrash?.(this.id, err);
  }
}
