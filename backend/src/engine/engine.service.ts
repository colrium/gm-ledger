import { Injectable, Logger } from '@nestjs/common';
import { Chess } from 'chess.js';
import {
  StockfishService,
  type EngineEvaluation,
} from './stockfish.service';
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
}

@Injectable()
export class EngineService {
  private readonly logger = new Logger(EngineService.name);

  constructor(private readonly stockfish: StockfishService) {}

  /** Evaluate a single FEN position from the side-to-move's perspective. */
  async evaluateFen(fen: string, depth = 18): Promise<EngineEvaluation> {
    return this.stockfish.evaluate({ fen, depth });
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
  async analyseSanMoves(sanMoves: string[], depth = 16): Promise<PgnAnalysisResult> {
    const chess = new Chess();
    const fens: string[] = [chess.fen()];
    for (const san of sanMoves) {
      chess.move(san);
      fens.push(chess.fen());
    }

    const moves: MoveEval[] = [];
    for (let ply = 0; ply < sanMoves.length; ply++) {
      const fenBefore = fens[ply];
      const [before, after] = await Promise.all([
        this.stockfish.evaluate({ fen: fenBefore, depth }),
        this.stockfish.evaluate({ fen: fens[ply + 1], depth }),
      ]);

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
   * Accuracy proxy from centipawn losses (exponential decay), 0–100.
   * Roughly mirrors popular accuracy formulas.
   */
  private computeAccuracy(moves: MoveEval[], color: 'w' | 'b'): number {
    const relevant = moves.filter((_, i) => (i % 2 === 0) === (color === 'w'));
    if (relevant.length === 0) return 100;
    const avgCpl =
      relevant.reduce((sum, m) => sum + m.centipawnLoss, 0) / relevant.length;
    const accuracy = 103.1668 * Math.exp(-0.04354 * avgCpl) - 3.1669;
    return Math.round(Math.min(100, Math.max(0, accuracy)) * 10) / 10;
  }

  /** Extract SAN move list from a PGN string. */
  sanFromPgn(pgn: string): string[] {
    const chess = new Chess();
    chess.loadPgn(pgn);
    return chess.history();
  }
}
