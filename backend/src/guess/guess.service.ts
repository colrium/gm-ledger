import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Chess } from 'chess.js';
import { PrismaService } from '../prisma/prisma.service';
import { EngineService } from '../engine/engine.service';
import { toUsernameSet } from '../progress/user-color';
import { compareGuess, GUESS_CLASSES, type GuessComparison } from './guess';

/** Depth for one guess: enough to judge an idea without a long wait. */
export const GUESS_DEPTH = 14;

export interface GuessGameRow {
  id: string;
  whiteUsername: string | null;
  blackUsername: string | null;
  openingName: string | null;
  playedAt: string | null;
  result: string | null;
  accuracy: number | null;
  color: 'w' | 'b';
}

export interface GuessPosition {
  gameId: string;
  ply: number;
  fen: string;
  playerColor: 'w' | 'b';
  playedSan: string;
  classification: string;
  /** Position label for the panel. Nothing about the answer. */
  opening: string | null;
}

export interface GuessResult extends GuessComparison {
  guessSan: string | null;
  playedSan: string;
  bestSan: string | null;
  classification: string;
  /** Player-perspective pawn scores, for the panel. */
  guessPawns: number | null;
  bestPawns: number | null;
  playedPawns: number | null;
  message: string;
}

@Injectable()
export class GuessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: EngineService,
  ) {}

  /** Analysed games the player can replay, newest first. */
  async games(userId: string): Promise<GuessGameRow[]> {
    const rows = await this.prisma.game.findMany({
      where: {
        account: { userId, purpose: 'SYNCED' },
        analysis: { is: { status: 'COMPLETED' } },
      },
      orderBy: [{ playedAt: 'desc' }, { id: 'desc' }],
      take: 25,
      select: {
        id: true,
        whiteUsername: true,
        blackUsername: true,
        openingName: true,
        playedAt: true,
        result: true,
        analysis: { select: { accuracyWhite: true, accuracyBlack: true } },
      },
    });
    const usernames = toUsernameSet(
      await this.prisma.platformAccount.findMany({
        where: { userId, purpose: 'SYNCED' },
        select: { username: true },
      }),
    );
    return rows
      .map((row): GuessGameRow | null => {
        const white = row.whiteUsername?.trim().toLowerCase() ?? '';
        const black = row.blackUsername?.trim().toLowerCase() ?? '';
        const color: 'w' | 'b' | null = usernames.has(white)
          ? 'w'
          : usernames.has(black)
            ? 'b'
            : null;
        if (!color || !row.analysis) return null;
        return {
          id: row.id,
          whiteUsername: row.whiteUsername,
          blackUsername: row.blackUsername,
          openingName: row.openingName,
          playedAt: row.playedAt ? row.playedAt.toISOString() : null,
          result: row.result ? String(row.result) : null,
          accuracy:
            color === 'w'
              ? row.analysis.accuracyWhite
              : row.analysis.accuracyBlack,
          color,
        };
      })
      .filter((row): row is GuessGameRow => row !== null);
  }

  /** The first real error of the game, with no answer in the payload. */
  async position(userId: string, gameId: string): Promise<GuessPosition> {
    const game = await this.loadGame(userId, gameId);
    const move = game.analysis?.moves.find((row) =>
      GUESS_CLASSES.includes(row.classification),
    );
    if (!move) {
      throw new NotFoundException(
        'No mistake was stored in this game. Analyse it again or pick another game.',
      );
    }
    return {
      gameId,
      ply: move.ply,
      // `fenBefore` is the position the player had to move in.
      fen: move.fenBefore,
      playerColor: move.ply % 2 === 0 ? 'w' : 'b',
      playedSan: move.san,
      classification: move.classification,
      opening: game.openingName ?? null,
    };
  }

  /**
   * Score the guess against the move played and the engine's first choice.
   * The answer is only in the response, never in the position read.
   */
  async attempt(
    userId: string,
    input: { gameId: string; ply: number; move: string },
  ): Promise<GuessResult> {
    const game = await this.loadGame(userId, input.gameId);
    const move = game.analysis?.moves.find((row) => row.ply === input.ply);
    if (!move) {
      throw new NotFoundException('That move is not in this game');
    }

    const chess = new Chess(move.fenBefore);
    let guessSan: string | null = null;
    let guessUci: string | null = null;
    try {
      const played = chess.move(input.move);
      if (played) {
        guessSan = played.san;
        guessUci = `${played.from}${played.to}${played.promotion ?? ''}`;
      }
    } catch {
      guessSan = null;
    }
    if (!guessUci) {
      throw new BadRequestException('That move is not legal in this position');
    }

    const guessCp = await this.engine.scoreMove(move.fenBefore, guessUci, GUESS_DEPTH);
    const bestCp = move.bestMove
      ? await this.engine.scoreMove(move.fenBefore, move.bestMove, GUESS_DEPTH)
      : null;
    const playedCp = move.playedUci
      ? await this.engine.scoreMove(move.fenBefore, move.playedUci, GUESS_DEPTH)
      : null;

    const comparison = compareGuess({ guessCp, bestCp, playedCp });
    const bestSan = move.bestMove
      ? this.sanFor(move.fenBefore, move.bestMove)
      : null;
    const toPawns = (value: number | null) =>
      value === null ? null : Math.round((value / 100) * 10) / 10;

    return {
      ...comparison,
      guessSan,
      playedSan: move.san,
      bestSan,
      classification: move.classification,
      guessPawns: toPawns(guessCp),
      bestPawns: toPawns(bestCp),
      playedPawns: toPawns(playedCp),
      message: this.message(comparison.verdict),
    };
  }

  private message(verdict: GuessComparison['verdict']): string {
    switch (verdict) {
      case 'great':
        return 'That is as good as the engine’s choice.';
      case 'equal':
        return 'Better than what you played in the game, though not the engine’s first choice.';
      case 'behind':
        return 'That improves on the game move, but the engine found something stronger.';
      case 'worse':
        return 'That is not better than the move you played. Try the idea again.';
      default:
        return 'The position could not be judged.';
    }
  }

  private sanFor(fen: string, uci: string): string | null {
    const chess = new Chess(fen);
    try {
      const move = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? 'q' : undefined,
      });
      return move?.san ?? null;
    } catch {
      return null;
    }
  }

  private async loadGame(userId: string, gameId: string) {
    const game = await this.prisma.game.findFirst({
      where: {
        id: gameId,
        account: { userId, purpose: 'SYNCED' },
      },
      select: {
        id: true,
        openingName: true,
        analysis: {
          select: {
            status: true,
            moves: {
              orderBy: { ply: 'asc' },
              select: {
                ply: true,
                san: true,
                fenBefore: true,
                bestMove: true,
                playedUci: true,
                classification: true,
              },
            },
          },
        },
      },
    });
    if (!game) throw new NotFoundException('Game not found');
    return game;
  }
}
