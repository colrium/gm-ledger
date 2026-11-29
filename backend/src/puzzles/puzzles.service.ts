import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  checkAttempt,
  replaySolution,
  solutionSan,
  type Solution,
} from './puzzle-solution';

/** Puzzle as the solver sees it — never includes the solution. */
export interface PublicPuzzle {
  id: string;
  /** Position the player starts from (after the opponent's setup move). */
  fen: string;
  playerColor: 'w' | 'b';
  rating: number;
  themes: string[];
  gameUrl: string | null;
  openingTags: string[];
  /** Player moves to find. */
  moveCount: number;
}

export interface AttemptResult {
  correct: boolean;
  /** Opponent's reply to apply, when the answer continues. */
  reply: { uci: string; san: string; fen: string } | null;
  solved: boolean;
  retries: number;
  /** Full solution in SAN once the puzzle is solved. */
  solution?: { san: string; uci: string }[];
}

export interface PuzzleStats {
  rating: number;
  solved: number;
  attempts: number;
  accuracy: number;
  streak: number;
  bestStreak: number;
  themes: { theme: string; attempted: number; solved: number; accuracy: number }[];
}

/** Wrong tries within this window belong to the same attempt. */
const ATTEMPT_WINDOW_MS = 30 * 60 * 1000;
const ELO_K = 32;

@Injectable()
export class PuzzlesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Pick an unsolved puzzle for the player. Deterministic given the player's
   * attempt count (so it is testable) but rotates as they solve, so the same
   * puzzle is not served twice in a row.
   */
  async next(
    userId: string,
    query: { theme?: string; minRating?: number; maxRating?: number } = {},
  ): Promise<PublicPuzzle> {
    const solved = await this.prisma.puzzleAttempt.findMany({
      where: { userId, solved: true },
      select: { puzzleId: true },
      distinct: ['puzzleId'],
    });

    const rating: { gte?: number; lte?: number } = {};
    if (query.minRating !== undefined) rating.gte = query.minRating;
    if (query.maxRating !== undefined) rating.lte = query.maxRating;

    const candidates = await this.prisma.puzzle.findMany({
      where: {
        id: { notIn: solved.map((row) => row.puzzleId) },
        ...(Object.keys(rating).length > 0 ? { rating } : {}),
        ...(query.theme ? { themes: { has: query.theme } } : {}),
      },
      orderBy: [{ rating: 'asc' }, { id: 'asc' }],
      take: 20,
    });
    if (candidates.length === 0) {
      throw new NotFoundException(
        query.theme
          ? `No puzzles left for theme "${query.theme}"`
          : 'No puzzles available — run `npm run puzzles:import` on the backend',
      );
    }

    const attempts = await this.prisma.puzzleAttempt.count({ where: { userId } });
    const puzzle = candidates[attempts % candidates.length]!;
    const solution = this.solutionFor(puzzle.fen, puzzle.moves);

    return {
      id: puzzle.id,
      fen: solution.startFen,
      playerColor: solution.playerColor,
      rating: puzzle.rating,
      themes: puzzle.themes,
      gameUrl: puzzle.gameUrl,
      openingTags: puzzle.openingTags,
      moveCount: Math.ceil((solution.steps.length - 1) / 2),
    };
  }

  /**
   * Judge one player move. The client never decides correctness; it sends the
   * position it moved in and the UCI move, and gets back whether the stored
   * solution contains it. Wrong answers and the final solve are persisted;
   * correct intermediate moves are just progress.
   */
  async attempt(
    userId: string,
    puzzleId: string,
    input: { fen: string; move: string; durationMs?: number },
  ): Promise<AttemptResult> {
    const puzzle = await this.prisma.puzzle.findUnique({ where: { id: puzzleId } });
    if (!puzzle) throw new NotFoundException(`Unknown puzzle "${puzzleId}"`);
    const solution = this.solutionFor(puzzle.fen, puzzle.moves);

    let check: ReturnType<typeof checkAttempt>;
    try {
      check = checkAttempt(solution, input.fen, input.move);
    } catch {
      throw new BadRequestException(
        'That position is not one of the player’s moves in this puzzle',
      );
    }

    const since = new Date(Date.now() - ATTEMPT_WINDOW_MS);
    const priorWrong = await this.prisma.puzzleAttempt.count({
      where: { userId, puzzleId, solved: false, createdAt: { gte: since } },
    });

    if (check.correct && check.solved) {
      // A puzzle already solved by this user keeps its result but must not
      // move the rating again — otherwise easy puzzles could be farmed.
      const alreadySolved = await this.prisma.puzzleAttempt.findFirst({
        where: { userId, puzzleId, solved: true },
        select: { id: true },
      });
      await this.prisma.puzzleAttempt.create({
        data: {
          userId,
          puzzleId,
          solved: true,
          retries: priorWrong,
          durationMs: input.durationMs ?? null,
        },
      });
      if (!alreadySolved) await this.updateRating(userId, puzzle.rating);
      return {
        correct: true,
        reply: null,
        solved: true,
        retries: priorWrong,
        solution: solutionSan(solution),
      };
    }

    if (!check.correct) {
      await this.prisma.puzzleAttempt.create({
        data: {
          userId,
          puzzleId,
          solved: false,
          retries: priorWrong + 1,
          durationMs: input.durationMs ?? null,
        },
      });
      return {
        correct: false,
        reply: null,
        solved: false,
        retries: priorWrong + 1,
      };
    }

    return {
      correct: true,
      reply: check.reply,
      solved: false,
      retries: priorWrong,
    };
  }

  async stats(userId: string): Promise<PuzzleStats> {
    const [user, rows] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { puzzleRating: true },
      }),
      this.prisma.puzzleAttempt.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 2000,
        select: { puzzleId: true, solved: true },
      }),
    ]);

    const solvedIds = new Set(rows.filter((r) => r.solved).map((r) => r.puzzleId));
    const attempts = rows.length;
    const wins = rows.filter((r) => r.solved).length;

    let streak = 0;
    for (const row of rows) {
      if (!row.solved) break;
      streak++;
    }
    let bestStreak = 0;
    let run = 0;
    for (const row of [...rows].reverse()) {
      run = row.solved ? run + 1 : 0;
      bestStreak = Math.max(bestStreak, run);
    }

    // Themes are per puzzle, so a run of wrong attempts still counts.
    const themeRows =
      rows.length > 0
        ? await this.prisma.puzzle.findMany({
            where: { id: { in: [...new Set(rows.map((r) => r.puzzleId))] } },
            select: { id: true, themes: true },
          })
        : [];
    const themes = new Map<string, { attempted: number; solved: number }>();
    for (const puzzle of themeRows) {
      for (const theme of puzzle.themes) {
        const entry = themes.get(theme) ?? { attempted: 0, solved: 0 };
        entry.attempted++;
        if (solvedIds.has(puzzle.id)) entry.solved++;
        themes.set(theme, entry);
      }
    }

    return {
      rating: user?.puzzleRating ?? 1200,
      solved: solvedIds.size,
      attempts,
      accuracy: attempts === 0 ? 0 : wins / attempts,
      streak,
      bestStreak,
      themes: [...themes.entries()]
        .map(([theme, entry]) => ({
          theme,
          attempted: entry.attempted,
          solved: entry.solved,
          accuracy: entry.solved / Math.max(1, entry.attempted),
        }))
        .sort((a, b) => b.attempted - a.attempted),
    };
  }

  /** Win-only Elo: the puzzle is the opponent, solved = 1, everything else 0. */
  private async updateRating(userId: string, puzzleRating: number): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { puzzleRating: true },
    });
    const current = user?.puzzleRating ?? 1200;
    const expected = 1 / (1 + 10 ** ((puzzleRating - current) / 400));
    const next = Math.round(current + ELO_K * (1 - expected));
    await this.prisma.user.update({
      where: { id: userId },
      data: { puzzleRating: next },
    });
  }

  private solutionFor(fen: string, moves: string): Solution {
    try {
      return replaySolution(fen, moves);
    } catch {
      throw new ServiceUnavailableException('Puzzle data is malformed');
    }
  }
}
