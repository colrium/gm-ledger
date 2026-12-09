import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  checkAttempt,
  fenAtStep,
  positionKey,
  replaySolution,
  solutionSan,
  type Solution,
} from './puzzle-solution';
import {
  DESTINATION_HINT_LEVEL,
  MAX_HINT_LEVEL,
  hintFor,
  type PuzzleHint,
} from './puzzle-hint';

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
  /** Opaque id of the server-owned solve session for this puzzle. */
  sessionId: string;
  session: PuzzleSessionMetrics;
}

/** Server-owned facts about one solve. */
export interface PuzzleSessionMetrics {
  sessionId: string;
  status: 'ACTIVE' | 'SOLVED' | 'ABANDONED';
  /** Server-measured time since the session started. */
  elapsedMs: number;
  wrongMoves: number;
  /** Highest hint level revealed (0 = none). */
  hintsUsed: number;
}

export interface AttemptResult {
  correct: boolean;
  /** Opponent's reply to apply, when the answer continues. */
  reply: { uci: string; san: string; fen: string } | null;
  solved: boolean;
  retries: number;
  /** Final server-measured duration, present when this attempt solved it. */
  durationMs?: number;
  /** Full solution in SAN once the puzzle is solved. */
  solution?: { san: string; uci: string }[];
  session: PuzzleSessionMetrics;
}

export interface HintResult extends PuzzleHint {
  session: PuzzleSessionMetrics;
}

export interface PuzzleStats {
  rating: number;
  /** Distinct puzzles solved (event history). */
  solved: number;
  /** Attempt rows: every wrong try plus each final solve. */
  attempts: number;
  accuracy: number;
  streak: number;
  bestStreak: number;
  /** Server-owned solve sessions, by terminal state. */
  sessions: {
    total: number;
    solved: number;
    abandoned: number;
    active: number;
  };
  /** Sum of wrong moves across every session. */
  wrongMoves: number;
  /** Average server duration of solved sessions. */
  averageSolveMs: number | null;
  /** Average hints used in solved sessions. */
  averageHintsPerSolve: number | null;
  themes: { theme: string; attempted: number; solved: number; accuracy: number }[];
}

/** An untouched session expires after two hours. */
const SESSION_TTL_MS = 2 * 60 * 60 * 1000;
/** Nearest puzzles loaded per side, and the window the pick rotates in. */
const NEAREST_CANDIDATES = 5;
const ELO_K = 32;

type SessionRow = {
  id: string;
  userId: string;
  puzzleId: string;
  status: 'ACTIVE' | 'SOLVED' | 'ABANDONED';
  startedAt: Date;
  completedAt: Date | null;
  step: number;
  wrongMoves: number;
  hintLevel: number;
  durationMs: number | null;
};

@Injectable()
export class PuzzlesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Pick an unsolved puzzle for the player and open a solve session for it.
   * Any other ACTIVE session the player left behind is abandoned first, so
   * only one solve is in flight at a time. The pick favours puzzles close to
   * the player's puzzle rating, so a stronger player does not start at the
   * easiest end of the table. Deterministic given the player's attempt count
   * but rotates as they solve, so the same puzzle is not served twice in a row.
   */
  async next(
    userId: string,
    query: { theme?: string; minRating?: number; maxRating?: number } = {},
  ): Promise<PublicPuzzle> {
    const now = new Date();
    await this.abandonActiveSessions(userId, now);

    const solved = await this.prisma.puzzleAttempt.findMany({
      where: { userId, solved: true },
      select: { puzzleId: true },
      distinct: ['puzzleId'],
    });

    const player = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { puzzleRating: true },
    });
    const target = player?.puzzleRating ?? 1200;

    const base = {
      id: { notIn: solved.map((row) => row.puzzleId) },
      ...(query.theme ? { themes: { has: query.theme } } : {}),
    };
    const bounds = {
      ...(query.minRating !== undefined ? { gte: query.minRating } : {}),
      ...(query.maxRating !== undefined ? { lte: query.maxRating } : {}),
    };
    // Nearest unsolved puzzles on each side of the player's rating, so a
    // stronger player is not sent to the easiest end of the table. Five per
    // side contain the true nearest five after the merge, and an empty side
    // needs no fallback.
    const [higher, lower] = await Promise.all([
      this.prisma.puzzle.findMany({
        where: {
          ...base,
          rating: { ...bounds, gte: Math.max(target, query.minRating ?? target) },
        },
        orderBy: [{ rating: 'asc' }, { id: 'asc' }],
        take: NEAREST_CANDIDATES,
      }),
      this.prisma.puzzle.findMany({
        where: { ...base, rating: { ...bounds, lt: target } },
        orderBy: [{ rating: 'desc' }, { id: 'asc' }],
        take: NEAREST_CANDIDATES,
      }),
    ]);

    const candidates = [...higher, ...lower]
      .sort(
        (a, b) =>
          Math.abs(a.rating - target) - Math.abs(b.rating - target) ||
          a.id.localeCompare(b.id),
      )
      .slice(0, NEAREST_CANDIDATES);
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

    const session = await this.prisma.puzzleSolveSession.create({
      data: { userId, puzzleId: puzzle.id },
    });

    return {
      id: puzzle.id,
      fen: solution.startFen,
      playerColor: solution.playerColor,
      rating: puzzle.rating,
      themes: puzzle.themes,
      gameUrl: puzzle.gameUrl,
      openingTags: puzzle.openingTags,
      moveCount: Math.ceil((solution.steps.length - 1) / 2),
      sessionId: session.id,
      session: this.metrics(session, now),
    };
  }

  /**
   * Judge one player move inside a solve session. The client never decides
   * correctness and never supplies the duration: the server compares the move
   * with the stored solution, counts the wrong move, and measures elapsed time
   * from the session's own `startedAt`.
   */
  async attempt(
    userId: string,
    puzzleId: string,
    input: { sessionId: string; fen: string; move: string },
  ): Promise<AttemptResult> {
    const session = await this.loadActiveSession(userId, puzzleId, input.sessionId);
    const puzzle = await this.prisma.puzzle.findUnique({ where: { id: puzzleId } });
    if (!puzzle) throw new NotFoundException(`Unknown puzzle "${puzzleId}"`);
    const solution = this.solutionFor(puzzle.fen, puzzle.moves);

    if (session.step < 1 || session.step >= solution.steps.length) {
      throw new BadRequestException('This solve session has no move left');
    }
    const expectedFen = fenAtStep(solution, session.step);
    if (positionKey(input.fen) !== positionKey(expectedFen)) {
      throw new BadRequestException(
        'That position is not the current state of this solve',
      );
    }

    let check: ReturnType<typeof checkAttempt>;
    try {
      check = checkAttempt(solution, input.fen, input.move);
    } catch {
      throw new BadRequestException(
        'That position is not one of the player’s moves in this puzzle',
      );
    }

    // The same position can recur later in a solution line; the session's own
    // step is authoritative, so refuse a check resolved to another step.
    if (check.step !== session.step) {
      throw new BadRequestException(
        'That position is not the current state of this solve',
      );
    }

    const now = new Date();
    const elapsedMs = this.elapsed(session.startedAt, now);

    if (!check.correct) {
      const wrongMoves = session.wrongMoves + 1;
      await this.prisma.puzzleSolveSession.update({
        where: { id: session.id },
        data: { wrongMoves: { increment: 1 } },
      });
      await this.prisma.puzzleAttempt.create({
        data: {
          userId,
          puzzleId,
          solved: false,
          retries: wrongMoves,
          durationMs: elapsedMs,
        },
      });
      return {
        correct: false,
        reply: null,
        solved: false,
        retries: wrongMoves,
        session: this.metrics({ ...session, wrongMoves }, now),
      };
    }

    if (!check.solved) {
      await this.prisma.puzzleSolveSession.update({
        where: { id: session.id },
        data: { step: session.step + 2 },
      });
      const advanced = { ...session, step: session.step + 2 };
      return {
        correct: true,
        reply: check.reply,
        solved: false,
        retries: session.wrongMoves,
        session: this.metrics(advanced, now),
      };
    }

    // Complete exactly once. `updateMany` with the ACTIVE guard makes a
    // duplicate final submit a 409 instead of a second rated solve.
    const completed = await this.prisma.puzzleSolveSession.updateMany({
      where: { id: session.id, status: 'ACTIVE' },
      data: {
        status: 'SOLVED',
        completedAt: now,
        durationMs: elapsedMs,
      },
    });
    if (completed.count === 0) {
      throw new ConflictException('This solve session is already finished');
    }

    // A puzzle already solved by this user keeps its result but must not
    // move the rating again: otherwise easy puzzles could be farmed.
    const alreadySolved = await this.prisma.puzzleAttempt.findFirst({
      where: { userId, puzzleId, solved: true },
      select: { id: true },
    });
    await this.prisma.puzzleAttempt.create({
      data: {
        userId,
        puzzleId,
        solved: true,
        retries: session.wrongMoves,
        durationMs: elapsedMs,
      },
    });
    // A hint that names the destination gives the move away, so such a solve
    // is recorded but not rated. Lower-level hints still earn the normal win.
    if (!alreadySolved && session.hintLevel < DESTINATION_HINT_LEVEL) {
      await this.updateRating(userId, puzzle.rating);
    }

    const ended = {
      ...session,
      status: 'SOLVED' as const,
      completedAt: now,
      durationMs: elapsedMs,
    };
    return {
      correct: true,
      reply: null,
      solved: true,
      retries: session.wrongMoves,
      durationMs: elapsedMs,
      solution: solutionSan(solution),
      session: this.metrics(ended, now),
    };
  }

  /**
   * Reveal the next hint level for the current step of an active session.
   * The ownership, puzzle, status and expiry checks are the same as an
   * attempt; the hint never includes a future move or a full UCI line.
   */
  async hint(
    userId: string,
    puzzleId: string,
    input: { sessionId: string },
  ): Promise<HintResult> {
    const session = await this.loadActiveSession(userId, puzzleId, input.sessionId);
    const puzzle = await this.prisma.puzzle.findUnique({ where: { id: puzzleId } });
    if (!puzzle) throw new NotFoundException(`Unknown puzzle "${puzzleId}"`);
    const solution = this.solutionFor(puzzle.fen, puzzle.moves);

    if (session.step < 1 || session.step >= solution.steps.length) {
      throw new BadRequestException('This solve session has no move left');
    }
    if (session.hintLevel >= MAX_HINT_LEVEL) {
      throw new BadRequestException('No further hints for this move');
    }

    const level = session.hintLevel + 1;
    const hint = hintFor(solution, session.step, level, puzzle.themes);
    const now = new Date();
    await this.prisma.puzzleSolveSession.update({
      where: { id: session.id },
      data: { hintLevel: level },
    });

    const advanced = { ...session, hintLevel: level };
    return {
      ...hint,
      session: this.metrics(advanced, now),
    };
  }

  async stats(userId: string): Promise<PuzzleStats> {
    const [user, rows, statusCounts, solvedAgg, allAgg] = await Promise.all([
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
      this.prisma.puzzleSolveSession.groupBy({
        by: ['status'],
        where: { userId },
        _count: { _all: true },
      }),
      this.prisma.puzzleSolveSession.aggregate({
        where: { userId, status: 'SOLVED' },
        _avg: { durationMs: true, hintLevel: true },
      }),
      this.prisma.puzzleSolveSession.aggregate({
        where: { userId },
        _sum: { wrongMoves: true },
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

    const counts = { ACTIVE: 0, SOLVED: 0, ABANDONED: 0 };
    for (const row of statusCounts) {
      counts[row.status] = row._count._all;
    }

    return {
      rating: user?.puzzleRating ?? 1200,
      solved: solvedIds.size,
      attempts,
      accuracy: attempts === 0 ? 0 : wins / attempts,
      streak,
      bestStreak,
      sessions: {
        total: counts.ACTIVE + counts.SOLVED + counts.ABANDONED,
        solved: counts.SOLVED,
        abandoned: counts.ABANDONED,
        active: counts.ACTIVE,
      },
      wrongMoves: allAgg._sum.wrongMoves ?? 0,
      averageSolveMs: solvedAgg._avg.durationMs ?? null,
      averageHintsPerSolve: solvedAgg._avg.hintLevel ?? null,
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

  /**
   * Load the session for this player/puzzle and refuse anything that is not a
   * live solve. A missing session and a session for another puzzle are the
   * same 404, so the endpoint does not confirm other users' session ids.
   */
  private async loadActiveSession(
    userId: string,
    puzzleId: string,
    sessionId: string,
  ): Promise<SessionRow> {
    const session = await this.prisma.puzzleSolveSession.findUnique({
      where: { id: sessionId },
    });
    if (!session || session.puzzleId !== puzzleId) {
      throw new NotFoundException('Solve session not found for this puzzle');
    }
    if (session.userId !== userId) {
      throw new ForbiddenException('Cross-user access is not allowed');
    }
    if (session.status !== 'ACTIVE') {
      throw new ConflictException('This solve session is already finished');
    }

    const now = new Date();
    if (now.getTime() - session.startedAt.getTime() > SESSION_TTL_MS) {
      await this.prisma.puzzleSolveSession.update({
        where: { id: session.id },
        data: {
          status: 'ABANDONED',
          completedAt: now,
          durationMs: SESSION_TTL_MS,
        },
      });
      throw new GoneException('This solve session expired; load a new puzzle');
    }
    return session as SessionRow;
  }

  /** Abandon whatever solve the player leaves behind when asking for another. */
  private async abandonActiveSessions(userId: string, now: Date): Promise<void> {
    const active = await this.prisma.puzzleSolveSession.findMany({
      where: { userId, status: 'ACTIVE' },
      select: { id: true, startedAt: true },
    });
    for (const session of active) {
      await this.prisma.puzzleSolveSession.update({
        where: { id: session.id },
        data: {
          status: 'ABANDONED',
          completedAt: now,
          durationMs: this.elapsed(session.startedAt, now),
        },
      });
    }
  }

  private metrics(
    session: {
      id: string;
      status: 'ACTIVE' | 'SOLVED' | 'ABANDONED';
      startedAt: Date;
      wrongMoves: number;
      hintLevel: number;
      durationMs?: number | null;
    },
    now: Date,
  ): PuzzleSessionMetrics {
    return {
      sessionId: session.id,
      status: session.status,
      elapsedMs:
        session.status === 'ACTIVE'
          ? this.elapsed(session.startedAt, now)
          : (session.durationMs ?? this.elapsed(session.startedAt, now)),
      wrongMoves: session.wrongMoves,
      hintsUsed: session.hintLevel,
    };
  }

  private elapsed(startedAt: Date, now: Date): number {
    return Math.max(0, now.getTime() - startedAt.getTime());
  }

  private solutionFor(fen: string, moves: string): Solution {
    try {
      return replaySolution(fen, moves);
    } catch {
      throw new ServiceUnavailableException('Puzzle data is malformed');
    }
  }
}
