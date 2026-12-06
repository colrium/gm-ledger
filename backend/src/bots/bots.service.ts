import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Chess } from 'chess.js';
import {
  StockfishService,
  type EngineEvaluation,
} from '../engine/stockfish.service';
import { BOT_CATALOG, findBot, type BotProfile } from './bot-catalog';
import { applyUci } from './uci';

/** Bot as the frontend sees it (no engine internals). */
export interface PublicBot {
  id: string;
  label: string;
  rating: number;
  description: string;
  /** A `profile:` bot the caller built, so they may rename or delete it. */
  editable?: boolean;
  /** A `profile:` bot built once from a rival archive every user can play. */
  shared?: boolean;
}

export interface BotMove {
  botId: string;
  uci: string;
  san: string;
  /** Position after the bot's move. */
  fen: string;
  rating: number;
  depth: number;
  /** Where the move came from, for profile bots only. */
  source?: 'tree' | 'engine';
}

/**
 * Plays a single move for a bot. Stateless: the caller sends a FEN and gets a
 * legal reply back, so the same service serves "vs bot" and any future
 * training mode without owning a game.
 */
@Injectable()
export class BotsService {
  constructor(private readonly stockfish: StockfishService) {}

  listBots(): PublicBot[] {
    return BOT_CATALOG.map(({ id, label, rating, description }) => ({
      id,
      label,
      rating,
      description,
    }));
  }

  async nextMove(input: { fen: string; botId: string }): Promise<BotMove> {
    const bot = findBot(input.botId);
    if (!bot) {
      throw new NotFoundException(`Unknown bot "${input.botId}"`);
    }

    let chess: Chess;
    try {
      chess = new Chess(input.fen);
    } catch {
      throw new BadRequestException('fen must be a legal position');
    }
    if (chess.isGameOver()) {
      throw new BadRequestException(
        'The position is already over — there is no move to play',
      );
    }

    const evaluation = await this.stockfish.evaluate({
      fen: chess.fen(),
      depth: bot.depth,
      movetime: bot.movetimeMs,
      multiPv: bot.multiPv,
      limitStrength: { elo: bot.rating },
    });

    const chosen = this.pickMove(evaluation, bot);
    if (!chosen) {
      throw new ServiceUnavailableException(
        'The engine returned no move for this position',
      );
    }

    const played =
      applyUci(chess, chosen) ??
      // Never hand back a move chess.js cannot make; the engine's own best
      // move is the one thing we know it stands behind.
      (evaluation.bestMove && evaluation.bestMove !== chosen
        ? applyUci(chess, evaluation.bestMove)
        : null);
    if (!played) {
      throw new ServiceUnavailableException(
        'The engine returned an illegal move for this position',
      );
    }

    return {
      botId: bot.id,
      uci: `${played.from}${played.to}${played.promotion ?? ''}`,
      san: played.san,
      fen: chess.fen(),
      rating: bot.rating,
      depth: evaluation.depth,
    };
  }

  /**
   * Choose among the MultiPV candidates. A forced mate is always played; a
   * centipawn position allows any candidate within `moveWindowCp` of the best,
   * picked uniformly — that is where the "deliberately imperfect" variation
   * comes from, on top of the engine's own Elo handicap.
   */
  private pickMove(
    evaluation: EngineEvaluation,
    bot: BotProfile,
  ): string | undefined {
    const lines = (evaluation.lines ?? []).filter((line) => line.move);
    if (lines.length === 0) return evaluation.bestMove;

    const best = lines[0];
    if (best.mate !== undefined) return best.move;

    const scored = lines.filter(
      (line) => line.mate === undefined && line.cp !== undefined,
    );
    if (scored.length === 0) return evaluation.bestMove ?? best.move;

    const bestCp = scored[0].cp!;
    const candidates = scored.filter(
      (line) => line.cp! >= bestCp - bot.moveWindowCp,
    );
    const index = Math.min(
      candidates.length - 1,
      Math.floor(Math.random() * candidates.length),
    );
    return candidates[index]!.move;
  }
}
