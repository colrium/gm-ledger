import { Injectable, Logger } from '@nestjs/common';
import { Chess } from 'chess.js';
import {
  StockfishService,
  type EngineEvaluation,
} from './stockfish.service';
import { PrismaService } from '../prisma/prisma.service';
import { AnalysisCancelledError } from '../common/analysis-cancelled.error';
import type { MoveClassification } from '@prisma/client';

export interface MoveEval {
  ply: number;
  san: string;
  /** The move actually played at this ply, UCI. */
  playedUci: string;
  /** Engine's best move in `fenBefore`, UCI (the arrow for this ply). */
  bestMove: string;
  /** Principal variation from `fenBefore`, UCI. */
  pv?: string[];
  fenBefore: string;
  evalBefore: number; // white-centric pawns
  evalAfter: number; // white-centric pawns
  centipawnLoss: number;
  classification: MoveClassification;
}

export interface PgnAnalysisResult {
  moves: MoveEval[];
  accuracyWhite: number;
  accuracyBlack: number;
  blunderCount: number;
  mistakeCount: number;
  inaccuracyCount: number;
  /** Share of positions served from EvalCache (0–1). */
  cacheHitRate?: number;
  /** Engine build that produced these scores. */
  engineVersion: string;
}

export interface AnalyseOptions {
  depth?: number;
  /** Skip the eval cache (e.g. for benchmarking). */
  skipCache?: boolean;
  /** Aborts between plies; used by `POST /api/analysis/:gameId/cancel`. */
  signal?: AbortSignal;
  /** Called after each ply completes: (done, total). */
  onProgress?: (done: number, total: number) => void;
}

@Injectable()
export class EngineService {
  private readonly logger = new Logger(EngineService.name);

  constructor(
    private readonly stockfish: StockfishService,
    private readonly prisma: PrismaService,
  ) {}

  /** Evaluate a single FEN position from the side-to-move's perspective. */
  async evaluateFen(fen: string, depth = 18): Promise<EngineEvaluation> {
    return this.evaluateCached(fen, depth);
  }

  /**
   * Convert a side-to-move centipawn score into a white-centric pawn score.
   * Mate scores are clamped to ±(20 pawns).
   */
  toWhiteCentiPawns(evaluation: EngineEvaluation, fen: string): number {
    const turn = fen.split(' ')[1] === 'w' ? 1 : -1;
    if (evaluation.mate !== undefined) {
      const pawns = evaluation.mate > 0 ? 20 : -20;
      return turn * pawns;
    }
    return turn * (evaluation.cp ?? 0) / 100;
  }

  /** Analyse a whole game given its move list in SAN (from the starting position). */
  async analyseSanMoves(
    sanMoves: string[],
    depth = 16,
    options: AnalyseOptions = {},
  ): Promise<PgnAnalysisResult> {
    const chess = new Chess();
    const fens: string[] = [chess.fen()];
    const played: string[] = [];
    for (const san of sanMoves) {
      // chess.js owns the move; we only record what it applied, in UCI.
      const move = chess.move(san);
      played.push(
        move ? `${move.from}${move.to}${move.promotion ?? ''}` : '',
      );
      fens.push(chess.fen());
    }

    const moves: MoveEval[] = [];
    let cacheHits = 0;
    let cacheLookups = 0;
    const count = (evaluation: EngineEvaluation & { fromCache?: boolean }) => {
      cacheLookups++;
      if (evaluation.fromCache) cacheHits++;
    };

    // Each position is the `after` of one ply and the `before` of the next, so
    // it is evaluated once and carried forward. Evaluating fens[ply] and
    // fens[ply + 1] per ply analysed the same position twice.
    let before = await this.evaluateCached(fens[0], depth, options.skipCache);
    count(before);
    for (let ply = 0; ply < sanMoves.length; ply++) {
      if (options.signal?.aborted) throw new AnalysisCancelledError();
      const fenBefore = fens[ply];
      const after = await this.evaluateCached(
        fens[ply + 1],
        depth,
        options.skipCache,
      );
      // Re-check after the engine call: cancelling while a position was being
      // searched must not add one more completed ply to the run.
      if (options.signal?.aborted) throw new AnalysisCancelledError();
      count(after);

      const evalBefore = this.toWhiteCentiPawns(before, fenBefore);
      const evalAfter = this.toWhiteCentiPawns(after, fens[ply + 1]);
      const mover = fenBefore.split(' ')[1] === 'w' ? 'w' : 'b';
      const sign = mover === 'w' ? 1 : -1;
      const lossRaw = (evalBefore - evalAfter) * sign * 100;
      const centipawnLoss = Math.max(0, Math.round(lossRaw));

      moves.push({
        ply,
        san: sanMoves[ply],
        playedUci: played[ply] ?? '',
        bestMove: before.bestMove ?? '',
        ...(before.pv ? { pv: before.pv } : {}),
        fenBefore,
        evalBefore,
        evalAfter,
        centipawnLoss,
        classification: this.classifyMove(
          centipawnLoss,
          evalBefore,
          evalAfter,
          mover,
        ),
      });
      before = after;
      options.onProgress?.(ply + 1, sanMoves.length);
    }

    const accuracyWhite = this.computeAccuracy(moves, 'w');
    const accuracyBlack = this.computeAccuracy(moves, 'b');

    return {
      moves,
      accuracyWhite,
      accuracyBlack,
      blunderCount: moves.filter((m) => m.classification === 'BLUNDER').length,
      mistakeCount: moves.filter((m) => m.classification === 'MISTAKE').length,
      inaccuracyCount: moves.filter(
        (m) => m.classification === 'INACCURACY',
      ).length,
      cacheHitRate: cacheLookups > 0 ? cacheHits / cacheLookups : 0,
      engineVersion: this.engineVersion(),
    };
  }

  /**
   * Threshold classification, adjusted for the position's own result.
   *
   * Centipawn loss alone calls +9.0 → +6.0 a 300cp BLUNDER even though the
   * mover is still winning by six pawns. When the move does not change the
   * outcome — the mover was already decided-winning and still is, or already
   * decided-lost and still is — severity is capped at INACCURACY. A move that
   * changes that state (+9.0 → +1.0, or +9.0 → mate against) keeps its weight.
   * `evalBefore`/`evalAfter` are white-centric; `mover` picks the sign.
   */
  classifyMove(
    centipawnLoss: number,
    evalBefore: number,
    evalAfter: number,
    mover: 'w' | 'b',
  ): MoveClassification {
    const sign = mover === 'w' ? 1 : -1;
    const before = evalBefore * sign;
    const after = evalAfter * sign;
    const DECIDED = 4;
    // A mate score (clamped to ±20 pawns) is never softened: walking into mate
    // from an already-lost position is still the worst move on the board.
    const mateScore = Math.abs(evalAfter) >= 19;
    const stillDecided =
      !mateScore &&
      ((before >= DECIDED && after >= DECIDED) ||
        (before <= -DECIDED && after <= -DECIDED));
    const severity = this.lossSeverity(centipawnLoss);
    return stillDecided
      ? this.minSeverity(severity, 'INACCURACY')
      : severity;
  }

  /** Plain centipawn-loss buckets, before any position context. */
  private lossSeverity(centipawnLoss: number): MoveClassification {
    if (centipawnLoss < 10) return 'BEST';
    if (centipawnLoss < 25) return 'EXCELLENT';
    if (centipawnLoss < 50) return 'GOOD';
    if (centipawnLoss < 100) return 'INACCURACY';
    if (centipawnLoss < 250) return 'MISTAKE';
    return 'BLUNDER';
  }

  /** The less severe of two classifications. */
  private minSeverity(
    a: MoveClassification,
    b: MoveClassification,
  ): MoveClassification {
    const order: MoveClassification[] = [
      'BEST',
      'EXCELLENT',
      'GOOD',
      'INACCURACY',
      'MISTAKE',
      'BLUNDER',
    ];
    return order.indexOf(a) <= order.indexOf(b) ? a : b;
  }

  /**
   * White's expected score (win percentage, 0–100) for a white-centric pawn
   * evaluation. Logistic mapping, clamped to ±20 pawns so mate scores stay
   * finite.
   */
  winPercent(whitePawns: number): number {
    const cp = Math.max(-2000, Math.min(2000, whitePawns * 100));
    return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
  }

  /**
   * Per-color accuracy (0–100) from the win-probability lost on each move.
   *
   * The decay curve is Lichess's published accuracy curve
   * (`103.1668 * exp(-0.04354 * x) - 3.1669`); its input is a drop in **win
   * percentage points**, not raw centipawns. Feeding it centipawn loss — as an
   * earlier version did — turns one 4.5-pawn blunder into a single-digit
   * accuracy for the whole game. Each move's accuracy is clamped, then the
   * color's score is the mean of its moves.
   */
  computeAccuracy(moves: MoveEval[], color: 'w' | 'b'): number {
    const relevant = moves.filter((_, i) => (i % 2 === 0) === (color === 'w'));
    if (relevant.length === 0) return 100;
    const sum = relevant.reduce((total, move) => {
      const before = this.winPercent(move.evalBefore);
      const after = this.winPercent(move.evalAfter);
      const lost = Math.abs(before - after);
      const moveAccuracy = 103.1668 * Math.exp(-0.04354 * lost) - 3.1669;
      return total + Math.min(100, Math.max(0, moveAccuracy));
    }, 0);
    return Math.round((sum / relevant.length) * 10) / 10;
  }

  /** Engine build identity used to key cached evaluations. */
  private engineVersion(): string {
    return this.stockfish.getEngineName() ?? 'unknown';
  }

  /**
   * Delete cached evaluations older than `maxAgeDays` (the analysis cache has
   * no natural bound otherwise: every run adds ~2 rows per ply). Runs nightly
   * via `EvalCacheMaintenanceService`; returns the number of rows removed.
   */
  async pruneEvalCache(maxAgeDays = 90): Promise<number> {
    const cutoff = new Date(Date.now() - maxAgeDays * 24 * 60 * 60_000);
    const { count } = await this.prisma.evalCache.deleteMany({
      where: { createdAt: { lt: cutoff } },
    });
    return count;
  }

  /**
   * Evaluate with EvalCache lookup. Cached rows store side-to-move cp/mate
   * exactly as Stockfish reported them, keyed by engine build so an upgrade
   * cannot serve an old build's score inside a new run.
   */
  private async evaluateCached(
    fen: string,
    depth: number,
    skipCache = false,
  ): Promise<EngineEvaluation & { fromCache?: boolean }> {
    const engineVersion = this.engineVersion();
    if (!skipCache) {
      try {
        const cached = await this.prisma.evalCache.findUnique({
          where: {
            fen_depth_engineVersion: { fen, depth, engineVersion },
          },
        });
        if (cached) {
          return {
            depth,
            cp: cached.cp ?? undefined,
            mate: cached.mate ?? undefined,
            bestMove: cached.bestMove ?? undefined,
            pv: cached.pv ? cached.pv.split(' ') : undefined,
            fromCache: true,
          };
        }
      } catch (err) {
        // Cache is best-effort — a DB blip must not fail analysis.
        this.logger.warn(`EvalCache lookup failed: ${(err as Error).message}`);
      }
    }

    const fresh = await this.stockfish.evaluate({ fen, depth });

    try {
      await this.prisma.evalCache.upsert({
        where: { fen_depth_engineVersion: { fen, depth, engineVersion } },
        create: {
          fen,
          depth,
          engineVersion,
          cp: fresh.cp,
          mate: fresh.mate,
          bestMove: fresh.bestMove,
          pv: fresh.pv?.join(' '),
        },
        update: {
          cp: fresh.cp,
          mate: fresh.mate,
          bestMove: fresh.bestMove,
          pv: fresh.pv?.join(' '),
        },
      });
    } catch (err) {
      this.logger.warn(`EvalCache store failed: ${(err as Error).message}`);
    }
    return fresh;
  }

  /** Extract SAN move list from a PGN string. */
  sanFromPgn(pgn: string): string[] {
    const chess = new Chess();
    chess.loadPgn(pgn);
    return chess.history();
  }
}
