import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Chess, type PieceSymbol } from 'chess.js';
import { EngineService } from '../engine/engine.service';
import { explainMove } from '../engine/move-explanation';
import type { MoveClassification } from '@prisma/client';

/** One judged move, as the play page's coach feed renders it. */
export interface CoachComment {
  san: string;
  uci: string;
  classification: MoveClassification;
  centipawnLoss: number;
  /** Evaluations from the mover's point of view, in centipawns (mate clamped to 2000). */
  evalBeforeCp: number;
  evalAfterCp: number;
  bestMoveSan?: string;
  bestMoveUci?: string;
  /** The same grounded note a stored analysis writes for this move. */
  explanation: string;
}

/** The engine's suggested move for the side to move. */
export interface CoachSuggestion {
  bestMoveSan: string;
  bestMoveUci: string;
  /** Side-to-move evaluation in centipawns (mate clamped to 2000). */
  evalCp: number;
  mate?: number;
}

export const COACH_MIN_DEPTH = 8;
export const COACH_MAX_DEPTH = 16;
export const COACH_DEFAULT_DEPTH = 12;

/** Coach searches stay cheap: clamp any requested depth into the coach band. */
export function clampCoachDepth(depth?: number): number {
  if (depth === undefined || !Number.isFinite(depth)) {
    return COACH_DEFAULT_DEPTH;
  }
  return Math.min(
    COACH_MAX_DEPTH,
    Math.max(COACH_MIN_DEPTH, Math.round(depth)),
  );
}

/**
 * Judges one played move and suggests moves on request, for the `/play`
 * coach mode. Stateless, like the bot service: the client owns the game and
 * sends positions. Evaluations go through `EngineService.evaluateFen`, so a
 * position already analysed is served from EvalCache, and the explanation is
 * the stored-analysis note (`explainMove`), so coach and review never drift
 * into two vocabularies.
 *
 * The classification here uses the same buckets as a full run but without
 * the runner-up evidence, so GREAT and BRILLIANT are not awarded live: only
 * the centipawn buckets. A finished game saved from coach mode still gets
 * the full judgement when it is analysed.
 */
@Injectable()
export class CoachService {
  constructor(private readonly engine: EngineService) {}

  async comment(input: {
    fenBefore: string;
    san: string;
    depth?: number;
  }): Promise<CoachComment> {
    const chess = this.position(input.fenBefore);
    let played;
    try {
      played = chess.move(input.san);
    } catch {
      played = null;
    }
    if (!played) {
      throw new BadRequestException(
        `Move "${input.san}" is not legal in this position`,
      );
    }
    const fenAfter = chess.fen();
    const mover = played.color;
    const sign = mover === 'w' ? 1 : -1;
    const depth = clampCoachDepth(input.depth);

    const before = await this.engine.evaluateFen(input.fenBefore, depth);
    const after = await this.engine.evaluateFen(fenAfter, depth);
    const evalBefore =
      this.engine.toWhiteCentiPawns(before, input.fenBefore);
    const evalAfter = this.engine.toWhiteCentiPawns(after, fenAfter);
    const centipawnLoss = Math.max(
      0,
      Math.round((evalBefore - evalAfter) * sign * 100),
    );
    const uci = `${played.from}${played.to}${played.promotion ?? ''}`;
    const classification = this.engine.classifyMove(
      centipawnLoss,
      evalBefore,
      evalAfter,
      mover,
      { playedUci: uci, bestMove: before.bestMove },
    );
    const bestMoveSan = before.bestMove
      ? this.sanOf(input.fenBefore, before.bestMove)
      : undefined;

    return {
      san: played.san,
      uci,
      classification,
      centipawnLoss,
      evalBeforeCp: Math.round(evalBefore * sign * 100),
      evalAfterCp: Math.round(evalAfter * sign * 100),
      ...(bestMoveSan ? { bestMoveSan } : {}),
      ...(before.bestMove ? { bestMoveUci: before.bestMove } : {}),
      explanation: explainMove({
        fenBefore: input.fenBefore,
        fenAfter,
        san: played.san,
        playedUci: uci,
        bestMove: before.bestMove,
        bestReply: after.bestMove,
        evalBefore,
        evalAfter,
        centipawnLoss,
        classification,
        mateBefore: before.mate,
        mateAfter: after.mate,
      }),
    };
  }

  async suggest(input: { fen: string; depth?: number }): Promise<CoachSuggestion> {
    this.position(input.fen);
    const evaluation = await this.engine.evaluateFen(
      input.fen,
      clampCoachDepth(input.depth),
    );
    if (!evaluation.bestMove) {
      throw new ServiceUnavailableException(
        'The engine returned no move for this position',
      );
    }
    const san = this.sanOf(input.fen, evaluation.bestMove);
    if (!san) {
      throw new ServiceUnavailableException(
        'The engine returned a move that is not legal here',
      );
    }
    const evalCp =
      evaluation.mate !== undefined
        ? evaluation.mate > 0
          ? 2000
          : -2000
        : (evaluation.cp ?? 0);
    return {
      bestMoveSan: san,
      bestMoveUci: evaluation.bestMove,
      evalCp,
      ...(evaluation.mate !== undefined ? { mate: evaluation.mate } : {}),
    };
  }

  /** A legal, unfinished position, or a 400 that says which it was not. */
  private position(fen: string): Chess {
    let chess: Chess;
    try {
      chess = new Chess(fen);
    } catch {
      throw new BadRequestException('fen must be a legal position');
    }
    if (chess.isGameOver()) {
      throw new BadRequestException(
        'The position is already over, so there is no move to judge',
      );
    }
    return chess;
  }

  /** SAN of a UCI move in a position; null when chess.js will not play it. */
  private sanOf(fen: string, uci: string): string | null {
    try {
      const move = new Chess(fen).move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: (uci.slice(4, 5) || undefined) as PieceSymbol | undefined,
      });
      return move?.san ?? null;
    } catch {
      return null;
    }
  }
}
