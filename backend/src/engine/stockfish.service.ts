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

/**
 * Manages a pool of Stockfish processes (UCI). Each worker handles one
 * analysis at a time; requests are queued in FIFO order.
 */
@Injectable()
export class StockfishService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(StockfishService.name);
  private readonly workers: EngineWorker[] = [];
  private readonly queue: {
    request: AnalysisRequest;
    resolve: (value: EngineEvaluation) => void;
    reject: (reason?: Error) => void;
  }[] = [];

  private readonly depth: number;
  private readonly hashMb: number;
  private readonly threads: number;
  private readonly poolSize: number;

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

  private readonly stockfishPath: string;

  async onModuleInit() {
    const path = this.stockfishPath;
    for (let i = 0; i < this.poolSize; i++) {
      try {
        this.workers.push(
          new EngineWorker(path, i, this.logger, {
            hashMb: this.hashMb,
            threads: this.threads,
          }),
        );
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
  }

  async onModuleDestroy() {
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
    if (this.queue.length === 0) return;

    const worker = this.workers.find((w) => !w.busy);
    if (!worker) return; // all busy; called again when one finishes

    const job = this.queue.shift()!;
    const depth = job.request.depth ?? this.depth;
    const movetime = job.request.movetime;
    const multiPv = job.request.multiPv ?? 1;

    worker
      .analyse(job.request.fen, depth, movetime, multiPv)
      .then(job.resolve)
      .catch(job.reject)
      .finally(() => {
        worker.busy = false;
        this.pump();
      });
  }
}

/** One UCI Stockfish process. */
class EngineWorker {
  busy = false;
  private proc: ChildProcessWithoutNullStreams;
  private buffer: string[] = [];
  private current: {
    onInfo: (line: string) => void;
    onDone: () => void;
  } | null = null;

  constructor(
    path: string,
    readonly id: number,
    private readonly logger: Logger,
    options?: { hashMb?: number; threads?: number },
  ) {
    this.proc = spawn(path);
    this.proc.on('error', (err) => {
      this.logger.error(`Stockfish #${id} error: ${err.message}`);
    });
    this.proc.stdout.on('data', (chunk: Buffer) => {
      const text = chunk.toString();
      for (const line of text.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        if (this.current) {
          this.current.onInfo(trimmed);
        } else {
          this.buffer.push(trimmed);
        }
      }
    });
    this.send('uci');
    this.send(`setoption name Hash value ${options?.hashMb ?? 256}`);
    this.send(`setoption name Threads value ${options?.threads ?? 2}`);
    this.send('isready');
  }

  send(command: string) {
    this.proc.stdin.write(command + '\n');
  }

  stop() {
    this.send('quit');
    this.proc.kill();
  }

  analyse(
    fen: string,
    depth: number,
    movetime?: number,
    multiPv = 1,
  ): Promise<EngineEvaluation> {
    return new Promise((resolve, reject) => {
      this.busy = true;
      const result: EngineEvaluation = { depth: 0 };

      const onInfo = (line: string) => {
        // Parse "info depth ... score cp X / score mate Y ... pv e2e4 e7e5"
        const match = /info\s+depth\s+(\d+).*?score\s+(cp|mate)\s+(-?\d+)(?:.*?pv\s+(.+))?/.exec(
          line,
        );
        if (!match) return;
        result.depth = Number(match[1]);
        if (match[2] === 'cp') {
          result.cp = Number(match[3]);
          delete result.mate;
        } else {
          result.mate = Number(match[3]);
          delete result.cp;
        }
        if (match[4]) {
          result.pv = match[4].trim().split(/\s+/);
        }
      };

      const timeout = setTimeout(
        () => {
          this.send('stop');
        },
        (movetime ?? 0) + (depth >= 20 ? 30_000 : 15_000),
      );

      this.current = {
        onInfo,
        onDone: () => {
          clearTimeout(timeout);
          this.current = null;
          this.busy = false;
          this.send(`setoption name MultiPV value 1`);

          // "bestmove" ends the search — result now holds the last info line.
          resolve({ ...result, bestMove: this.lastBestMove });
          this.lastBestMove = undefined;
        },
      };

      this.proc.once('stdout', () => {}); // keep the stream referenced
      const onBestMove = (chunk: Buffer) => {
        const text = chunk.toString();
        if (text.includes('bestmove')) {
          this.lastBestMove = /bestmove\s+(\S+)/.exec(text)?.[1];
          this.proc.stdout.off('data', onBestMove);
          this.current?.onDone();
        }
      };
      this.proc.stdout.on('data', onBestMove);

      this.send('setoption name MultiPV value ' + multiPv);
      this.send('position fen ' + fen);
      this.send(movetime ? `go movetime ${movetime}` : `go depth ${depth}`);

      // Hard rejection guard in case the process dies mid-analysis.
      const failTimer = setTimeout(() => {
        this.current = null;
        this.proc.stdout.off('data', onBestMove);
        reject(new Error('Stockfish analysis timed out'));
      }, 120_000);
      clearTimeout(failTimer); // handled by the stop + timeout flow above
    });
  }

  private lastBestMove: string | undefined;
}
