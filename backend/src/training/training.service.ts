import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Chess } from 'chess.js';
import { PrismaService } from '../prisma/prisma.service';

/** Longest drill line. Six moves each is enough for a book drill. */
export const MAX_DRILL_PLIES = 12;
/** Default page of openings offered by the picker. */
export const OPENING_PICK_LIMIT = 20;
const OVERVIEW_LINES = 8;
/** Due lines returned by one queue read; `due` carries the true count. */
const REVIEW_QUEUE_LIMIT = 20;
const PICK_TRIES = 8;
/** Rows scanned for one search before filtering by colour and taking a page. */
const LIST_SCAN = 400;
/** Alternatives shown after the selected line in a walkthrough. */
const WALKTHROUGH_ALTERNATIVES = 4;
/** Family rows read for a walkthrough before picking alternatives. */
const FAMILY_SCAN = 600;
/** Rows scored when an exact search finds little, for the typo pass. */
const FUZZY_SCAN = 4000;
/** Least word similarity kept by the typo pass (1 - edits / longest word). */
const FUZZY_MIN_SCORE = 0.7;

export type TrainingColor = 'w' | 'b';

/** Spaced review ladder in days, indexed by consecutive clean passes. */
export const REVIEW_LADDER = [1, 3, 7, 16, 35, 75, 120] as const;
const DAY_MS = 24 * 60 * 60 * 1000;

export type ReviewOutcome = 'clean' | 'miss' | 'unfinished';

export interface ReviewState {
  /** Consecutive clean passes stored on the drill. */
  reps: number;
  /** Passes left unfinished stored on the drill. */
  lapses: number;
}

export interface ReviewSchedule {
  dueAt: Date;
  intervalDays: number;
  reps: number;
  lapses: number;
  lastOutcome: ReviewOutcome;
}

/** Days for a rung, floored at the first and capped at the top. */
export function reviewIntervalDays(reps: number): number {
  const rung = Math.min(Math.max(reps, 1), REVIEW_LADDER.length) - 1;
  return REVIEW_LADDER[rung];
}

/**
 * The schedule after one graded pass. Pure, so the ladder is tested without a
 * database. A clean pass promotes one rung, a pass with a wrong move demotes
 * one (never below a day, and not a lapse), and an unfinished pass resets the
 * ladder, counts a lapse and returns tomorrow.
 */
export function scheduleReview(
  state: ReviewState,
  outcome: ReviewOutcome,
  now: Date = new Date(),
): ReviewSchedule {
  const reps = Math.max(
    0,
    Math.min(Math.trunc(state.reps), REVIEW_LADDER.length),
  );
  const lapses = Math.max(0, Math.trunc(state.lapses));

  let nextReps: number;
  let nextLapses = lapses;
  let intervalDays: number;
  switch (outcome) {
    case 'clean':
      nextReps = Math.min(reps + 1, REVIEW_LADDER.length);
      intervalDays = reviewIntervalDays(nextReps);
      break;
    case 'miss':
      nextReps = Math.max(reps - 1, 0);
      intervalDays = reviewIntervalDays(nextReps);
      break;
    case 'unfinished':
      nextReps = 0;
      nextLapses = lapses + 1;
      intervalDays = REVIEW_LADDER[0];
      break;
  }

  return {
    dueAt: new Date(now.getTime() + intervalDays * DAY_MS),
    intervalDays,
    reps: nextReps,
    lapses: nextLapses,
    lastOutcome: outcome,
  };
}

/** The `color` column is a string at the database and API edge. */
export function isTrainingColor(value: unknown): value is TrainingColor {
  return value === 'w' || value === 'b';
}

export function parseTrainingColor(value: unknown): TrainingColor {
  if (!isTrainingColor(value)) {
    throw new BadRequestException('Colour must be "w" or "b"');
  }
  return value;
}

export function isReviewOutcome(value: unknown): value is ReviewOutcome {
  return value === 'clean' || value === 'miss' || value === 'unfinished';
}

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

export interface BookOpeningOption {
  id: string;
  eco: string | null;
  name: string;
  /** SAN of the drill line, so two lines with one name can be told apart. */
  moves: string[];
  /** Plies in the book line this drill uses. */
  plies: number;
  /** How many of those plies are yours. */
  yourMoves: number;
}

export interface BookOpeningPage {
  items: BookOpeningOption[];
  /** True when the search matched more rows than were scanned. */
  truncated: boolean;
  /** True when some items are close names rather than exact matches. */
  approximate: boolean;
}

export type OpeningGroupBy = 'family' | 'eco';

export interface BookOpeningFamily {
  /** Family name, or ECO code when grouping by ECO. */
  key: string;
  name: string;
  /** Drillable lines in this group for the colour asked for. */
  count: number;
}

export interface BookOpeningVariation extends BookOpeningOption {
  /** True for the line the picker selected. */
  selected: boolean;
  /**
   * 0-based ply where this line leaves the selected line, so the client can
   * name it on the board at that move. -1 for the selected line itself.
   */
  divergesAtPly: number;
  /** The move played at that ply: the branch the variation takes. */
  divergesWith: string | null;
}

export interface ReviewQueueItem {
  /** Opening id, which the trainer loads with `next?openingId=`. */
  id: string;
  eco: string | null;
  name: string;
  /** The colour this line is practised in. */
  color: TrainingColor;
  /** Plies in the drill, so the client can judge progress. */
  plies: number;
  /** How many of those plies are yours. */
  yourMoves: number;
  /** Null for a line trained before the schedule existed, or never reviewed. */
  dueAt: Date | null;
  lastTrainedAt: Date | null;
  /** Consecutive clean passes. */
  reps: number;
  /** Passes left unfinished. */
  lapses: number;
  lastOutcome: ReviewOutcome | null;
}

export interface ReviewQueue {
  items: ReviewQueueItem[];
  /** Rows due in total, which can exceed `items.length` at the cap. */
  due: number;
  /** Earliest future due date, null when nothing is waiting. */
  nextDueAt: Date | null;
}

export interface BookOpeningReviewResult extends ReviewQueueItem {
  /** Days until `dueAt`, from the review ladder. */
  intervalDays: number;
}

export interface DailySessionItem {
  kind: 'review' | 'book' | 'puzzle' | 'endgame';
  title: string;
  detail: string;
  href: string;
  /** Items of this kind waiting, when the server knows the count. */
  count: number | null;
}

export interface DailySession {
  /** The player's local day. */
  day: string;
  reviewDue: number;
  bookDue: number;
  /** Minutes the mixed session is expected to take. */
  budgetMinutes: number;
  items: DailySessionItem[];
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
    /** Plies in the line this drill uses, so the client can re-select it. */
    plies: number;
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

/** Never-reviewed lines sort before any date. */
const dueTime = (item: ReviewQueueItem): number =>
  item.dueAt ? item.dueAt.getTime() : Number.NEGATIVE_INFINITY;

/** "Sicilian Defense: Najdorf" belongs to the "Sicilian Defense" family. */
function openingFamily(name: string): string {
  const colon = name.indexOf(':');
  return (colon === -1 ? name : name.slice(0, colon)).trim();
}

/** Lowercase words only, so "Ruy López" and "ruy-lopez" compare alike. */
export function searchWords(value: string): string[] {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

/** Levenshtein distance: how many edits turn one word into the other. */
export function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length];
}

/**
 * 0..1 similarity of a typed query to an opening name, word by word: the
 * weakest query word decides, so "ruy lopes" still finds Ruy Lopez while a
 * single well-spelled word cannot carry a query whose other word is absent.
 */
export function fuzzyScore(query: string, name: string): number {
  const wanted = searchWords(query);
  const words = searchWords(name);
  if (wanted.length === 0 || words.length === 0) return 0;
  let weakest = 1;
  for (const token of wanted) {
    let best = 0;
    for (let index = 0; index < words.length; index++) {
      const word = words[index];
      const similarity =
        word === token || word.startsWith(token)
          ? 1
          : 1 - editDistance(token, word) / Math.max(token.length, word.length);
      // A name that opens with the word beats one that merely mentions it:
      // "Sicilian Defense" before "Benoni: Franco-Sicilian Hybrid".
      const score = Math.max(0, similarity - index * 0.04);
      if (score > best) best = score;
    }
    if (best < weakest) weakest = best;
  }
  return weakest;
}

/** Plies two SAN lines share before they diverge. */
function commonPlies(a: string[], b: string[]): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

@Injectable()
export class TrainingService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Stop a book line before your first move, so the client never receives the
   * move it is about to be asked for. A chosen opening is used as asked; with
   * none, a random line that has a move for the colour is picked.
   */
  async next(
    userId: string,
    color: TrainingColor,
    openingId?: string,
  ): Promise<BookOpeningDrill> {
    if (openingId) {
      const row = await this.prisma.opening.findUnique({
        where: { id: openingId },
      });
      if (!row) throw new NotFoundException(`Opening ${openingId} not found`);
      const drill = this.buildDrill(row, color);
      if (!drill) {
        throw new BadRequestException(
          `That book line has no move for ${color === 'w' ? 'White' : 'Black'}`,
        );
      }
      return drill;
    }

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
   * Search the book for lines the picker can offer. Only lines with a move for
   * the colour are listed, so a chosen drill always has something to find.
   */
  async openings(
    color: TrainingColor,
    search?: string,
    limit: number = OPENING_PICK_LIMIT,
  ): Promise<BookOpeningPage> {
    const q = search?.trim();
    const rows = await this.prisma.opening.findMany({
      where: q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { eco: { startsWith: q.toUpperCase() } },
            ],
          }
        : {},
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: LIST_SCAN,
      select: { id: true, eco: true, name: true, moves: true },
    });

    const items: BookOpeningOption[] = [];
    const exact = new Set<string>();
    for (const row of rows) {
      const option = this.buildOption(row, color);
      if (!option) continue;
      items.push(option);
      exact.add(option.id);
      if (items.length >= limit) break;
    }
    const truncated = rows.length === LIST_SCAN;
    if (!q || items.length >= limit) {
      return { items, truncated, approximate: false };
    }

    // Typo pass: a thin exact result usually means a misspelling, so score the
    // book by word similarity and append the closest names after the exact hits.
    const candidates = await this.prisma.opening.findMany({
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: FUZZY_SCAN,
      select: { id: true, eco: true, name: true, moves: true },
    });
    const near: { option: BookOpeningOption; score: number }[] = [];
    for (const row of candidates) {
      if (exact.has(row.id)) continue;
      const option = this.buildOption(row, color);
      if (!option) continue;
      const score = fuzzyScore(q, option.name);
      if (score < FUZZY_MIN_SCORE) continue;
      near.push({ option, score });
    }
    near.sort(
      (a, b) => b.score - a.score || a.option.name.localeCompare(b.option.name),
    );
    for (const { option } of near) {
      items.push(option);
      if (items.length >= limit) break;
    }
    return { items, truncated, approximate: items.length > exact.size };
  }

  /**
   * Group the book by name family or ECO code, so the picker can be browsed
   * without a search. Counts only include lines with a move for the colour.
   */
  async families(
    color: TrainingColor,
    by: OpeningGroupBy = 'family',
  ): Promise<BookOpeningFamily[]> {
    const rows = await this.prisma.opening.findMany({
      select: { id: true, eco: true, name: true, moves: true },
    });
    const counts = new Map<string, number>();
    for (const row of rows) {
      if (!this.buildOption(row, color)) continue;
      const key = by === 'eco' ? row.eco : openingFamily(row.name);
      if (!key) continue;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([key, count]) => ({ key, name: key, count }))
      .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
  }

  /**
   * The selected line plus one alternative per distinct divergence in its
   * family, ordered by how early they leave it, so the client can walk through
   * the opening before practising a line.
   */
  async walkthrough(
    openingId: string,
    color: TrainingColor,
  ): Promise<BookOpeningVariation[]> {
    const row = await this.prisma.opening.findUnique({
      where: { id: openingId },
    });
    if (!row) throw new NotFoundException(`Opening ${openingId} not found`);
    const opening = this.buildOption(row, color);
    if (!opening) {
      throw new BadRequestException('That line has no move for this colour');
    }

    const rows = await this.prisma.opening.findMany({
      where: { name: { startsWith: openingFamily(row.name) } },
      orderBy: { name: 'asc' },
      take: FAMILY_SCAN,
    });
    const seen = new Set<string>();
    const alternatives: { option: BookOpeningOption; shared: number }[] = [];
    for (const candidate of rows) {
      if (candidate.id === row.id) continue;
      const option = this.buildOption(candidate, color);
      if (!option) continue;
      const shared = commonPlies(opening.moves, option.moves);
      // A line that is a prefix of the selection has no branch to show.
      if (shared >= option.moves.length) continue;
      const key = `${shared}:${option.moves[shared]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      alternatives.push({ option, shared });
    }
    alternatives.sort(
      (a, b) =>
        a.shared - b.shared || a.option.name.localeCompare(b.option.name),
    );

    return [
      { ...opening, selected: true, divergesAtPly: -1, divergesWith: null },
      ...alternatives
        .slice(0, WALKTHROUGH_ALTERNATIVES)
        .map(({ option, shared }) => ({
          ...option,
          selected: false,
          divergesAtPly: shared,
          divergesWith: option.moves[shared] ?? null,
        })),
    ];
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
      await this.record(userId, opening.id, color, {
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
    await this.record(userId, opening.id, color, {
      correct: true,
      completed,
    });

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

  /**
   * Lines that are due: never reviewed (`dueAt` null) or past their date,
   * never-reviewed first and then the most overdue. Rows whose stored colour
   * no longer has a move in the line are skipped rather than shown broken.
   */
  async queue(userId: string): Promise<ReviewQueue> {
    const now = new Date();
    const [dueRows, next] = await Promise.all([
      this.prisma.openingDrill.findMany({
        where: {
          userId,
          OR: [{ dueAt: null }, { dueAt: { lte: now } }],
        },
        include: {
          opening: {
            select: { id: true, eco: true, name: true, moves: true },
          },
        },
      }),
      this.prisma.openingDrill.findFirst({
        where: { userId, dueAt: { gt: now } },
        orderBy: { dueAt: 'asc' },
        select: { dueAt: true },
      }),
    ]);

    // Postgres sorts NULLs last on ASC, so the order is fixed here, not in SQL.
    const due = dueRows
      .map((row) => this.buildReviewItem(row))
      .filter((item): item is ReviewQueueItem => item !== null)
      .sort(
        (a, b) =>
          dueTime(a) - dueTime(b) ||
          a.id.localeCompare(b.id) ||
          (a.color === b.color ? 0 : a.color === 'w' ? -1 : 1),
      );

    return {
      items: due.slice(0, REVIEW_QUEUE_LIMIT),
      due: due.length,
      nextDueAt: next?.dueAt ?? null,
    };
  }

  /**
   * Store the schedule for one graded pass. Grading lives here: a finished
   * pass with no wrong move is clean, a finished pass with any wrong move is a
   * miss, and a pass left unfinished resets with a lapse whatever it reported.
   */
  async review(
    userId: string,
    openingId: string,
    input: { color: TrainingColor; wrong: number; completed: boolean },
  ): Promise<BookOpeningReviewResult> {
    const opening = await this.prisma.opening.findUnique({
      where: { id: openingId },
      select: { id: true, eco: true, name: true, moves: true },
    });
    if (!opening) throw new NotFoundException(`Opening ${openingId} not found`);

    const color = parseTrainingColor(input.color);
    const line = openingMoves(opening.moves);
    const plies = Math.min(line.length, MAX_DRILL_PLIES);
    const yourMoves = this.yourMoves(plies, color);
    if (yourMoves === 0) {
      throw new BadRequestException('This line has no move for that colour');
    }

    // The client reports the pass; `wrong` is clamped, never trusted as a
    // verdict, and an unfinished pass wins over any wrong count.
    const reported = Number.isFinite(input.wrong) ? Math.trunc(input.wrong) : 0;
    const wrong = Math.min(Math.max(reported, 0), plies);
    const outcome: ReviewOutcome = !input.completed
      ? 'unfinished'
      : wrong > 0
        ? 'miss'
        : 'clean';

    const key = { userId, openingId, color };
    const stored = await this.prisma.openingDrill.findUnique({
      where: { userId_openingId_color: key },
      select: { reps: true, lapses: true, lastTrainedAt: true },
    });
    const schedule = scheduleReview(
      stored ?? { reps: 0, lapses: 0 },
      outcome,
    );
    await this.prisma.openingDrill.upsert({
      where: { userId_openingId_color: key },
      create: { ...key, ...schedule },
      update: { ...schedule },
    });

    return {
      id: opening.id,
      eco: opening.eco,
      name: opening.name,
      color,
      plies,
      yourMoves,
      dueAt: schedule.dueAt,
      lastTrainedAt: stored?.lastTrainedAt ?? null,
      reps: schedule.reps,
      lapses: schedule.lapses,
      lastOutcome: schedule.lastOutcome,
      intervalDays: schedule.intervalDays,
    };
  }

  /**
   * One mixed session for today: due review cards, a due book line, a puzzle
   * and an endgame. Counts come from the tables that own them, so the runner
   * never guesses what is waiting.
   */
  async dailySession(userId: string): Promise<DailySession> {
    const now = new Date();
    const [reviewDue, bookDue, puzzles, endgamePositions, user] =
      await Promise.all([
        this.prisma.reviewCard.count({
          where: { userId, dueAt: { lte: now } },
        }),
        this.prisma.openingDrill.count({
          where: {
            userId,
            OR: [{ dueAt: null }, { dueAt: { lte: now } }],
          },
        }),
        this.prisma.puzzle.count(),
        this.prisma.moveAnalysis.count({
          where: {
            ply: { gte: 60 },
            analysis: { userId, status: 'COMPLETED' },
          },
        }),
        this.prisma.user.findUnique({
          where: { id: userId },
          select: { timezone: true },
        }),
      ]);

    const items: DailySessionItem[] = [];
    if (reviewDue > 0) {
      items.push({
        kind: 'review',
        title: `${reviewDue} review card${reviewDue === 1 ? '' : 's'} due`,
        detail: 'Positions from your own games, scheduled by the review queue.',
        href: '/review',
        count: reviewDue,
      });
    }
    if (bookDue > 0) {
      items.push({
        kind: 'book',
        title: `${bookDue} book line${bookDue === 1 ? '' : 's'} due`,
        detail: 'Recall the opening lines you already practised.',
        href: '/training',
        count: bookDue,
      });
    }
    if (puzzles > 0) {
      items.push({
        kind: 'puzzle',
        title: 'One puzzle',
        detail: 'A tactics position at your rating.',
        href: '/puzzles',
        count: 1,
      });
    }
    if (endgamePositions > 0) {
      items.push({
        kind: 'endgame',
        title: 'One endgame drill',
        detail: 'Convert a winning position or hold a drawn one.',
        href: '/endgames',
        count: 1,
      });
    }

    return {
      day: this.localDay(now, user?.timezone ?? 'UTC'),
      reviewDue,
      bookDue,
      budgetMinutes: 10,
      items,
    };
  }

  /** The player's local calendar day, `2026-12-10`. */
  private localDay(date: Date, timezone: string): string {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(date);
    } catch {
      return date.toISOString().slice(0, 10);
    }
  }

  /** Totals and the most recently practised lines. */
  async overview(userId: string): Promise<TrainingOverview> {
    const where = { userId };
    const [aggregate, rows, practised] = await Promise.all([
      this.prisma.openingDrill.aggregate({
        where,
        _sum: { attempts: true, correct: true, wrong: true, completed: true },
      }),
      this.prisma.openingDrill.findMany({
        where,
        orderBy: [{ lastTrainedAt: 'desc' }, { id: 'asc' }],
        take: OVERVIEW_LINES,
        include: {
          opening: {
            select: { id: true, eco: true, name: true, moves: true },
          },
        },
      }),
      // One line trained as White and as Black is two drill rows but one
      // opening, so the practised count groups by opening.
      this.prisma.openingDrill.groupBy({ by: ['openingId'], where }),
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
      openingsPractised: practised.length,
      lines: rows.map((row) => ({
        id: row.opening.id,
        eco: row.opening.eco,
        name: row.opening.name,
        plies: Math.min(
          openingMoves(row.opening.moves).length,
          MAX_DRILL_PLIES,
        ),
        attempts: row.attempts,
        correct: row.correct,
        completed: row.completed,
        lastTrainedAt: row.lastTrainedAt,
      })),
    };
  }

  private buildReviewItem(row: {
    color: string;
    dueAt: Date | null;
    lastTrainedAt: Date | null;
    reps: number;
    lapses: number;
    lastOutcome: string | null;
    opening: { id: string; eco: string | null; name: string; moves: string };
  }): ReviewQueueItem | null {
    if (!isTrainingColor(row.color)) return null;
    const line = openingMoves(row.opening.moves);
    const plies = Math.min(line.length, MAX_DRILL_PLIES);
    const yourMoves = this.yourMoves(plies, row.color);
    if (yourMoves === 0) return null;
    return {
      id: row.opening.id,
      eco: row.opening.eco,
      name: row.opening.name,
      color: row.color,
      plies,
      yourMoves,
      dueAt: row.dueAt,
      lastTrainedAt: row.lastTrainedAt,
      reps: row.reps,
      lapses: row.lapses,
      lastOutcome: isReviewOutcome(row.lastOutcome) ? row.lastOutcome : null,
    };
  }

  private buildOption(
    row: { id: string; eco: string | null; name: string; moves: string },
    color: TrainingColor,
  ): BookOpeningOption | null {
    const line = openingMoves(row.moves);
    const plies = Math.min(line.length, MAX_DRILL_PLIES);
    for (let i = 0; i < plies; i++) {
      if (!isYourPly(i, color)) continue;
      return {
        id: row.id,
        eco: row.eco,
        name: row.name,
        moves: line.slice(0, plies),
        plies,
        yourMoves: this.yourMoves(plies, color),
      };
    }
    return null;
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
    color: string,
    result: { correct: boolean; completed: boolean },
  ): Promise<void> {
    const now = new Date();
    const drillColor = parseTrainingColor(color);
    await this.prisma.openingDrill.upsert({
      where: {
        userId_openingId_color: { userId, openingId, color: drillColor },
      },
      create: {
        userId,
        openingId,
        color: drillColor,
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
