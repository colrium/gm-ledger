import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Chess } from 'chess.js';
import { PrismaService } from '../prisma/prisma.service';

/** Longest drill line. Six moves each is enough for a book drill. */
export const MAX_DRILL_PLIES = 12;
const OVERVIEW_LINES = 8;
const PICK_TRIES = 8;

export type TrainingColor = 'w' | 'b';

export interface BookOpeningDrill {
  id: string;
  eco: string | null;
  name: string;
  color: TrainingColor;
  /** The SAN prefix already on the board, opponent replies included. */
  line: string[];
  /** FEN of that prefix. */
  fen: string;
  /** Index of your first move in the full book line. */
  yourMoveIndex: number;
  /** How many moves are yours in this drill. */
  yourMoves: number;
  /** Plies in this drill. */
  plies: number;
}

export interface BookOpeningAttemptResult {
  correct: boolean;
  /** The book move, revealed only after a wrong attempt. */
  expected: string | null;
  /** The prefix after a correct move; unchanged after a wrong one. */
  line: string[];
  fen: string;
  completed: boolean;
  color: TrainingColor;
  yourMoves: number;
  plies: number;
}

export interface TrainingOverview {
  attempts: number;
  correct: number;
  wrong: number;
  completed: number;
  /** Correct share of your moves, 0 when nothing is stored yet. */
  accuracy: number;
  openingsPractised: number;
  lines: {
    id: string;
    eco: string | null;
    name: string;
    attempts: number;
    correct: number;
    completed: number;
    lastTrainedAt: Date | null;
  }[];
}

/** Split a stored move list into SAN tokens. */
export function openingMoves(moves: string): string[] {
  return moves.trim().split(/\s+/).filter(Boolean);
}

/** Replay a SAN prefix with chess.js; the rules engine owns legality. */
export function fenForLine(line: string[]): string {
  const chess = new Chess();
  for (const san of line) chess.move(san);
  return chess.fen();
}

const isYourPly = (ply: number, color: TrainingColor) =>
  (ply % 2 === 0) === (color === 'w');

@Injectable()
export class TrainingService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Pick a random book line and stop before your first move, so the client
   * never receives the move it is about to be asked for.
   */
  async next(userId: string, color: TrainingColor): Promise<BookOpeningDrill> {
    const total = await this.prisma.opening.count();
    if (total === 0) {
      throw new NotFoundException('No book openings are stored yet');
    }
    for (let attempt = 0; attempt < PICK_TRIES; attempt++) {
      const skip = Math.floor(Math.random() * total);
      const [row] = await this.prisma.opening.findMany({
        orderBy: { id: 'asc' },
        skip,
        take: 1,
      });
      if (!row) continue;
      const drill = this.buildDrill(row, color);
      if (drill) return drill;
    }
    throw new NotFoundException(
      `No book line with a move for ${color === 'w' ? 'White' : 'Black'} was found`,
    );
  }

  /**
   * Judge your move against the stored book. A wrong move changes nothing on
   * the board; a correct one advances through the opponent's book replies and
   * stops at your next turn or at the end of the drill.
   */
  async attempt(
    userId: string,
    openingId: string,
    input: { color: TrainingColor; line: string[]; move: string },
  ): Promise<BookOpeningAttemptResult> {
    const opening = await this.prisma.opening.findUnique({
      where: { id: openingId },
    });
    if (!opening) throw new NotFoundException(`Opening ${openingId} not found`);

    const moves = openingMoves(opening.moves);
    const plies = Math.min(moves.length, MAX_DRILL_PLIES);
    const { color, line } = input;
    if (line.length > plies) {
      throw new BadRequestException('That line is longer than this drill');
    }
    for (let i = 0; i < line.length; i++) {
      if (line[i] !== moves[i]) {
        throw new BadRequestException('That position is not in this book line');
      }
    }
    if (!isYourPly(line.length, color)) {
      throw new BadRequestException('It is not your move in this drill');
    }
    if (line.length >= plies) {
      throw new BadRequestException('This drill is already complete');
    }

    const expected = moves[line.length];
    const fen = fenForLine(line);
    const chess = new Chess(fen);
    if (chess.isGameOver()) {
      throw new BadRequestException('The drill position is already over');
    }

    let playedSan: string | null = null;
    try {
      playedSan = chess.move(input.move)?.san ?? null;
    } catch {
      playedSan = null;
    }
    if (!playedSan) {
      throw new BadRequestException('That move is not legal in this position');
    }

    if (playedSan !== expected) {
      await this.record(userId, opening.id, {
        correct: false,
        completed: false,
      });
      return {
        correct: false,
        expected,
        line,
        fen,
        completed: false,
        color,
        yourMoves: this.yourMoves(plies, color),
        plies,
      };
    }

    const next = [...line, playedSan];
    // Play the opponent's book replies until your next turn or the end.
    while (next.length < plies && !isYourPly(next.length, color)) {
      next.push(moves[next.length]);
    }
    const completed = next.length >= plies;
    await this.record(userId, opening.id, { correct: true, completed });

    return {
      correct: true,
      expected: null,
      line: next,
      fen: fenForLine(next),
      completed,
      color,
      yourMoves: this.yourMoves(plies, color),
      plies,
    };
  }

  /** Totals and the most recently practised lines. */
  async overview(userId: string): Promise<TrainingOverview> {
    const where = { userId };
    const [aggregate, rows] = await Promise.all([
      this.prisma.openingDrill.aggregate({
        where,
        _sum: { attempts: true, correct: true, wrong: true, completed: true },
        _count: { _all: true },
      }),
      this.prisma.openingDrill.findMany({
        where,
        orderBy: [{ lastTrainedAt: 'desc' }, { id: 'asc' }],
        take: OVERVIEW_LINES,
        include: { opening: { select: { id: true, eco: true, name: true } } },
      }),
    ]);

    const attempts = aggregate._sum.attempts ?? 0;
    const correct = aggregate._sum.correct ?? 0;
    return {
      attempts,
      correct,
      wrong: aggregate._sum.wrong ?? 0,
      completed: aggregate._sum.completed ?? 0,
      accuracy:
        attempts > 0 ? Math.round((correct / attempts) * 1000) / 10 : 0,
      openingsPractised: aggregate._count._all,
      lines: rows.map((row) => ({
        id: row.opening.id,
        eco: row.opening.eco,
        name: row.opening.name,
        attempts: row.attempts,
        correct: row.correct,
        completed: row.completed,
        lastTrainedAt: row.lastTrainedAt,
      })),
    };
  }

  private buildDrill(
    row: { id: string; eco: string | null; name: string; moves: string },
    color: TrainingColor,
  ): BookOpeningDrill | null {
    const moves = openingMoves(row.moves);
    const plies = Math.min(moves.length, MAX_DRILL_PLIES);
    let yourMoveIndex = -1;
    for (let i = 0; i < plies; i++) {
      if (isYourPly(i, color)) {
        yourMoveIndex = i;
        break;
      }
    }
    if (yourMoveIndex < 0) return null;
    const line = moves.slice(0, yourMoveIndex);
    return {
      id: row.id,
      eco: row.eco,
      name: row.name,
      color,
      line,
      fen: fenForLine(line),
      yourMoveIndex,
      yourMoves: this.yourMoves(plies, color),
      plies,
    };
  }

  private yourMoves(plies: number, color: TrainingColor): number {
    let count = 0;
    for (let i = 0; i < plies; i++) {
      if (isYourPly(i, color)) count++;
    }
    return count;
  }

  private async record(
    userId: string,
    openingId: string,
    result: { correct: boolean; completed: boolean },
  ): Promise<void> {
    const now = new Date();
    await this.prisma.openingDrill.upsert({
      where: { userId_openingId: { userId, openingId } },
      create: {
        userId,
        openingId,
        attempts: 1,
        correct: result.correct ? 1 : 0,
        wrong: result.correct ? 0 : 1,
        completed: result.completed ? 1 : 0,
        lastTrainedAt: now,
      },
      update: {
        attempts: { increment: 1 },
        ...(result.correct
          ? { correct: { increment: 1 } }
          : { wrong: { increment: 1 } }),
        ...(result.completed ? { completed: { increment: 1 } } : {}),
        lastTrainedAt: now,
      },
    });
  }
}
