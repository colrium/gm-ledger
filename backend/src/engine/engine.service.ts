import { Injectable, Logger } from '@nestjs/common';
import { Chess } from 'chess.js';
import {
  StockfishService,
  type EngineEvaluation,
} from './stockfish.service';
import { PrismaService } from '../prisma/prisma.service';
import type { MoveClassification } from '@prisma/client';

export interface MoveEval {
  ply: number;
  san: string;
  uci: string;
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
  /** Share of plies served from EvalCache (0–1). */
  cacheHitRate?: number;
}

export interface AnalyseOptions {
  depth?: number;
  /** Skip the eval cache (e.g. for benchmarking). */
  skipCache?: boolean;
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
    for (const san of sanMoves) {
      chess.move(san);
      fens.push(chess.fen());
    }

    const moves: MoveEval[] = [];
    let cacheHits = 0;
    let cacheLookups = 0;
    for (let ply = 0; ply < sanMoves.length; ply++) {
      const fenBefore = fens[ply];
      const [before, after] = await Promise.all([
        this.evaluateCached(fenBefore, depth, options.skipCache),
        this.evaluateCached(fens[ply + 1], depth, options.skipCache),
      ]);
      cacheLookups += 2;
      cacheHits += [before, after].filter((e) => e.fromCache).length;

      const evalBefore = this.toWhiteCentiPawns(before, fenBefore);
      const evalAfter = this.toWhiteCentiPawns(after, fens[ply + 1]);
      const mover = fenBefore.split(' ')[1] === 'w' ? 1 : -1;
      const lossRaw = (evalBefore - evalAfter) * mover * 100;
      const centipawnLoss = Math.max(0, Math.round(lossRaw));

      moves.push({
        ply,
        san: sanMoves[ply],
        uci: before.bestMove ?? '',
        fenBefore,
        evalBefore,
        evalAfter,
        centipawnLoss,
        classification: this.classifyMove(centipawnLoss, evalBefore, evalAfter),
      });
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
    };
  }

  /** Threshold-based classification (mirrors common chess-site heuristics). */
  classifyMove(
    centipawnLoss: number,
    _evalBefore: number,
    _evalAfter: number,
  ): MoveClassification {
    if (centipawnLoss < 10) return 'BEST';
    if (centipawnLoss < 25) return 'EXCELLENT';
    if (centipawnLoss < 50) return 'GOOD';
    if (centipawnLoss < 100) return 'INACCURACY';
    if (centipawnLoss < 250) return 'MISTAKE';
    return 'BLUNDER';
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

  /**
   * Evaluate with EvalCache lookup. Cached rows store side-to-move cp/mate
   * exactly as Stockfish reported them.
   */
  private async evaluateCached(
    fen: string,
    depth: number,
    skipCache = false,
  ): Promise<EngineEvaluation & { fromCache?: boolean }> {
    if (!skipCache) {
      try {
        const cached = await this.prisma.evalCache.findUnique({
          where: { fen_depth: { fen, depth } },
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
        where: { fen_depth: { fen, depth } },
        create: {
          fen,
          depth,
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
