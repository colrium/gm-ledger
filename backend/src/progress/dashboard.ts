/**
 * Pure computations behind the progress dashboard panels (frontend Milestone
 * 17, backend Milestone 19). Games in, rows out: everything here is unit
 * tested without a database, and nothing here writes.
 */

import { DESTINATION_HINT_LEVEL } from '../puzzles/puzzle-hint';
import { hourReader } from './tilt';
import { phaseOfPly, type GamePhase } from './phases';
import { userColor } from './user-color';

/** The game fields the dashboard reads (structural, so specs stay small). */
export interface DashboardGame {
  id?: string;
  playedAt: Date | null;
  timeClass: string | null;
  result: string | null;
  openingName?: string | null;
  whiteUsername: string | null;
  blackUsername: string | null;
  whiteRating: number | null;
  blackRating: number | null;
  analysis: {
    accuracyWhite: number | null;
    accuracyBlack: number | null;
  } | null;
}

export interface TimeClassRatingRow {
  timeClass: string;
  games: number;
  latestRating: number | null;
  averageRating: number | null;
  winRate: number | null;
}

export interface OpeningRateRow {
  name: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number | null;
  avgAccuracy: number | null;
  sampleGameIds: string[];
}

export interface HourBucket {
  hour: number;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number | null;
  accuracy: number | null;
}

export interface ClockPhaseRow {
  phase: GamePhase;
  moves: number;
  averageSecondsPerMove: number | null;
  averageSecondsLeft: number | null;
}

export interface ClockReport {
  /** Games whose PGN carried at least one clock reading. */
  gamesWithClock: number;
  /** Moves with a measurable time spent (the first move of each side has none). */
  moves: number;
  averageSecondsPerMove: number | null;
  averageSecondsLeft: number | null;
  byPhase: ClockPhaseRow[];
}

export interface PuzzleTrendPoint {
  date: string;
  rating: number;
}

export interface GameSwing {
  gameId: string;
  playedAt: string | null;
  timeClass: string | null;
  result: string | null;
  opening: string | null;
  opponent: string | null;
  color: 'w' | 'b';
  accuracy: number | null;
  /** Largest absolute eval change on the player's own moves, in pawns. */
  swingPawns: number;
  move: {
    ply: number;
    san: string;
    classification: string;
    evalBefore: number;
    evalAfter: number;
    centipawnLoss: number;
  };
}

const round1 = (value: number) => Math.round(value * 10) / 10;
const average = (sum: number, count: number) =>
  count > 0 ? round1(sum / count) : null;

/** The player's own accuracy for one game, or null when it has no analysis. */
export function playerAccuracy(
  game: Pick<DashboardGame, 'analysis'>,
  color: 'w' | 'b',
): number | null {
  if (!game.analysis) return null;
  const value =
    color === 'b' ? game.analysis.accuracyBlack : game.analysis.accuracyWhite;
  return value === null || value === undefined ? null : value;
}

/** Rating, games and win rate per time class, busiest class first. */
export function ratingByTimeClass(
  games: DashboardGame[],
  usernames: Set<string>,
): TimeClassRatingRow[] {
  const rows = new Map<
    string,
    {
      games: number;
      wins: number;
      losses: number;
      ratingSum: number;
      ratingCount: number;
      latestRating: number | null;
      latestAt: number | null;
    }
  >();

  for (const game of games) {
    const color = userColor(game, usernames);
    if (!color) continue;
    const key = game.timeClass ?? 'UNKNOWN';
    const row = rows.get(key) ?? {
      games: 0,
      wins: 0,
      losses: 0,
      ratingSum: 0,
      ratingCount: 0,
      latestRating: null,
      latestAt: null,
    };
    row.games++;
    if (game.result === 'WIN') row.wins++;
    else if (game.result === 'LOSS') row.losses++;

    const rating = color === 'b' ? game.blackRating : game.whiteRating;
    if (rating !== null && rating !== undefined && rating > 0) {
      row.ratingSum += rating;
      row.ratingCount++;
      const at = game.playedAt?.getTime() ?? null;
      // A game without a date only fills an empty slot; it never displaces a
      // dated reading.
      if (row.latestRating === null || (at !== null && (row.latestAt === null || at > row.latestAt))) {
        row.latestRating = rating;
        row.latestAt = at;
      }
    }
    rows.set(key, row);
  }

  return [...rows.entries()]
    .map(([timeClass, row]) => {
      const decisive = row.wins + row.losses;
      return {
        timeClass,
        games: row.games,
        latestRating: row.latestRating,
        averageRating: row.ratingCount
          ? Math.round(row.ratingSum / row.ratingCount)
          : null,
        winRate: decisive ? round1((row.wins / decisive) * 100) : null,
      };
    })
    .sort((a, b) => b.games - a.games || a.timeClass.localeCompare(b.timeClass));
}

/** 24 local-hour buckets, always all 24 so the chart keeps its shape. */
export function hourBuckets(
  games: DashboardGame[],
  usernames: Set<string>,
  timezone: string,
): HourBucket[] {
  const buckets = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    games: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    accuracySum: 0,
    accuracyCount: 0,
  }));

  const hourOf = hourReader(timezone);
  for (const game of games) {
    if (!game.playedAt) continue;
    const color = userColor(game, usernames);
    if (!color) continue;
    const bucket = buckets[hourOf(game.playedAt)];
    bucket.games++;
    if (game.result === 'WIN') bucket.wins++;
    else if (game.result === 'LOSS') bucket.losses++;
    else if (game.result === 'DRAW') bucket.draws++;
    const accuracy = playerAccuracy(game, color);
    if (accuracy !== null) {
      bucket.accuracySum += accuracy;
      bucket.accuracyCount++;
    }
  }

  return buckets.map((bucket) => {
    const decisive = bucket.wins + bucket.losses;
    return {
      hour: bucket.hour,
      games: bucket.games,
      wins: bucket.wins,
      draws: bucket.draws,
      losses: bucket.losses,
      winRate: decisive ? round1((bucket.wins / decisive) * 100) : null,
      accuracy: average(bucket.accuracySum, bucket.accuracyCount),
    };
  });
}

/**
 * The hour with the best win rate once it has a real sample. Five decisive
 * games is the floor: a 3-0 start is not a "best hour". Ties go to the hour
 * with more decisive games, then the earlier hour, so the pick is stable.
 */
export function bestHour(
  hours: HourBucket[],
  minDecisive = 5,
): { hour: number; winRate: number; games: number } | null {
  let best: { hour: number; winRate: number; games: number } | null = null;
  for (const bucket of hours) {
    const decisive = bucket.wins + bucket.losses;
    if (decisive < minDecisive || bucket.winRate === null) continue;
    if (
      !best ||
      bucket.winRate > best.winRate ||
      (bucket.winRate === best.winRate && decisive > best.games)
    ) {
      best = { hour: bucket.hour, winRate: bucket.winRate, games: decisive };
    }
  }
  return best;
}

/**
 * Opening win rates across every stored game, not just analysed ones. The
 * opening name is import metadata, so a player with one analysis still sees
 * an honest table for their whole archive.
 */
export function openingRows(
  games: DashboardGame[],
  usernames: Set<string>,
): OpeningRateRow[] {
  const rows = new Map<
    string,
    {
      games: number;
      wins: number;
      draws: number;
      losses: number;
      accuracySum: number;
      accuracyCount: number;
      sampleGameIds: string[];
    }
  >();

  for (const game of games) {
    const color = userColor(game, usernames);
    if (!color) continue;
    const name = game.openingName ?? 'Unknown opening';
    const row = rows.get(name) ?? {
      games: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      accuracySum: 0,
      accuracyCount: 0,
      sampleGameIds: [],
    };
    row.games++;
    if (game.result === 'WIN') row.wins++;
    else if (game.result === 'DRAW') row.draws++;
    else if (game.result === 'LOSS') row.losses++;
    if (game.id && row.sampleGameIds.length < 3) {
      row.sampleGameIds.push(game.id);
    }
    const accuracy = playerAccuracy(game, color);
    if (accuracy !== null) {
      row.accuracySum += accuracy;
      row.accuracyCount++;
    }
    rows.set(name, row);
  }

  return [...rows.entries()]
    .map(([name, row]) => {
      const decisive = row.wins + row.losses;
      return {
        name,
        games: row.games,
        wins: row.wins,
        draws: row.draws,
        losses: row.losses,
        winRate: decisive ? round1((row.wins / decisive) * 100) : null,
        avgAccuracy: average(row.accuracySum, row.accuracyCount),
        sampleGameIds: row.sampleGameIds,
      };
    })
    .sort((a, b) => b.games - a.games || a.name.localeCompare(b.name))
    .slice(0, 20);
}

/** Movetext only: the leading tag-pair block is dropped, not parsed. */
function movetext(pgn: string): string {
  const lines = pgn.split('\n');
  let index = 0;
  while (
    index < lines.length &&
    (lines[index].trim() === '' || lines[index].trimStart().startsWith('['))
  ) {
    index++;
  }
  return lines.slice(index).join(' ');
}

/**
 * SAN moves and the clock reading after each move (seconds left, or null).
 * Reads PGN `[%clk h:mm:ss]` comments, which is what chess.com stores. The
 * Lichess adapter rebuilds PGNs without comments, so those games simply have
 * no clock data instead of a guessed one.
 */
export function parsePgnClocks(pgn: string): {
  sans: string[];
  clocks: (number | null)[];
} {
  const sans: string[] = [];
  const clocks: (number | null)[] = [];
  const token = /\d+\.(?:\.\.)?|\{[^}]*\}|[^\s{}]+/g;
  let match: RegExpExecArray | null;

  while ((match = token.exec(movetext(pgn))) !== null) {
    const value = match[0];
    if (value.startsWith('{')) {
      const clock = /\[%clk\s+(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)\]/.exec(
        value,
      );
      if (clock && sans.length > 0) {
        clocks[sans.length - 1] = Math.round(
          Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3]),
        );
      }
      continue;
    }
    if (/^\d+\./.test(value)) continue;
    if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(value)) continue;
    if (value === '...' || value.startsWith('$') || value.startsWith(';')) {
      continue;
    }
    // Annotations (`!`, `?`, `!?`) are not part of the SAN.
    sans.push(value.replace(/[!?]+$/, ''));
    clocks.push(null);
  }

  return { sans, clocks };
}

export interface ClockSample {
  ply: number;
  /** Seconds between this move and the player's previous move; null on the first. */
  spent: number | null;
  left: number;
}

/** The player's own clock readings in one game. */
export function clockSamples(pgn: string, color: 'w' | 'b'): ClockSample[] {
  const { clocks } = parsePgnClocks(pgn);
  const samples: ClockSample[] = [];
  for (let ply = 0; ply < clocks.length; ply++) {
    const mover = ply % 2 === 0 ? 'w' : 'b';
    if (mover !== color) continue;
    const left = clocks[ply];
    if (left === null || left === undefined) continue;
    const previous = ply >= 2 ? clocks[ply - 2] : null;
    const raw = previous === null || previous === undefined ? null : previous - left;
    // A negative or multi-hour gap is a malformed comment, not a think time.
    const spent = raw !== null && raw >= 0 && raw <= 6 * 3600 ? raw : null;
    samples.push({ ply, spent, left });
  }
  return samples;
}

/** Average move time and clock left, overall and by phase. */
export function clockReport(
  games: Array<{
    pgn: string;
    whiteUsername: string | null;
    blackUsername: string | null;
  }>,
  usernames: Set<string>,
): ClockReport {
  const phases: Record<
    GamePhase,
    { spentSum: number; spentCount: number; leftSum: number; leftCount: number }
  > = {
    opening: { spentSum: 0, spentCount: 0, leftSum: 0, leftCount: 0 },
    middlegame: { spentSum: 0, spentCount: 0, leftSum: 0, leftCount: 0 },
    endgame: { spentSum: 0, spentCount: 0, leftSum: 0, leftCount: 0 },
  };
  let gamesWithClock = 0;
  let spentSum = 0;
  let spentCount = 0;
  let leftSum = 0;
  let leftCount = 0;

  for (const game of games) {
    const color = userColor(game, usernames);
    if (!color) continue;
    const samples = clockSamples(game.pgn, color);
    if (samples.length === 0) continue;
    gamesWithClock++;
    for (const sample of samples) {
      const phase = phases[phaseOfPly(sample.ply)];
      phase.leftSum += sample.left;
      phase.leftCount++;
      leftSum += sample.left;
      leftCount++;
      if (sample.spent !== null) {
        phase.spentSum += sample.spent;
        phase.spentCount++;
        spentSum += sample.spent;
        spentCount++;
      }
    }
  }

  return {
    gamesWithClock,
    moves: spentCount,
    averageSecondsPerMove: average(spentSum, spentCount),
    averageSecondsLeft: average(leftSum, leftCount),
    byPhase: (Object.keys(phases) as GamePhase[]).map((phase) => {
      const row = phases[phase];
      return {
        phase,
        moves: row.spentCount,
        averageSecondsPerMove: average(row.spentSum, row.spentCount),
        averageSecondsLeft: average(row.leftSum, row.leftCount),
      };
    }),
  };
}

export interface SolvedSessionLike {
  puzzleId: string;
  completedAt: Date | null;
  hintLevel: number;
  puzzleRating: number;
}

/**
 * Replay the server's own win-only Elo rule over solved sessions, in order.
 * Solves that do not move the rating are skipped (a repeat puzzle, or a solve
 * where the level-3 hint named the destination), which is exactly the rule
 * `PuzzlesService` applies on write. The series is aligned to the stored
 * current rating so its last point is the number the rest of the app shows.
 */
export function puzzleRatingTrend(
  sessions: SolvedSessionLike[],
  currentRating: number,
  maxPoints = 60,
): { rating: number; solved: number; trend: PuzzleTrendPoint[] } {
  const seen = new Set<string>();
  const points: PuzzleTrendPoint[] = [];
  let rating = 1200;
  let solved = 0;

  for (const session of sessions) {
    if (!session.completedAt || seen.has(session.puzzleId)) continue;
    seen.add(session.puzzleId);
    solved++;
    if (session.hintLevel >= DESTINATION_HINT_LEVEL) continue;
    const expected = 1 / (1 + 10 ** ((session.puzzleRating - rating) / 400));
    rating = Math.round(rating + 32 * (1 - expected));
    points.push({ date: session.completedAt.toISOString(), rating });
  }

  if (points.length > 0 && rating !== currentRating) {
    const offset = currentRating - rating;
    for (const point of points) point.rating += offset;
  }

  return {
    rating: currentRating,
    solved,
    trend: downsample(points, maxPoints),
  };
}

/** Keep the first and last point and an even spread in between. */
function downsample(
  points: PuzzleTrendPoint[],
  maxPoints: number,
): PuzzleTrendPoint[] {
  if (points.length <= maxPoints) return points;
  const step = (points.length - 1) / (maxPoints - 1);
  const kept: PuzzleTrendPoint[] = [];
  const seen = new Set<number>();
  for (let i = 0; i < maxPoints; i++) {
    const index = Math.round(i * step);
    if (seen.has(index)) continue;
    seen.add(index);
    kept.push(points[index]);
  }
  return kept;
}

export interface AnalysedGame extends DashboardGame {
  id: string;
  analysis: {
    accuracyWhite: number | null;
    accuracyBlack: number | null;
    moves: Array<{
      ply: number;
      san: string;
      evalBefore: number;
      evalAfter: number;
      centipawnLoss: number;
      classification: string;
    }>;
  } | null;
}

/**
 * The biggest eval swing on the player's own moves per game, largest first.
 * Swings are white-centric pawn deltas, so the sign does not matter: a move
 * that throws away 7 pawns and one that wins 7 are both swings.
 */
export function biggestSwings(
  games: AnalysedGame[],
  usernames: Set<string>,
  take = 5,
): GameSwing[] {
  const rows: GameSwing[] = [];

  for (const game of games) {
    const color = userColor(game, usernames);
    if (!color || !game.analysis) continue;
    let biggest: GameSwing['move'] | null = null;
    let swing = 0;
    for (const move of game.analysis.moves) {
      if ((move.ply % 2 === 0 ? 'w' : 'b') !== color) continue;
      const delta = Math.abs(move.evalAfter - move.evalBefore);
      if (delta > swing) {
        swing = delta;
        biggest = {
          ply: move.ply,
          san: move.san,
          classification: move.classification,
          evalBefore: move.evalBefore,
          evalAfter: move.evalAfter,
          centipawnLoss: move.centipawnLoss,
        };
      }
    }
    if (!biggest) continue;
    const opponent =
      color === 'w' ? game.blackUsername : game.whiteUsername;
    rows.push({
      gameId: game.id,
      playedAt: game.playedAt ? game.playedAt.toISOString() : null,
      timeClass: game.timeClass,
      result: game.result,
      opening: game.openingName ?? null,
      opponent: opponent ?? null,
      color,
      accuracy: playerAccuracy(game, color),
      swingPawns: round1(swing),
      move: biggest,
    });
  }

  return rows
    .sort((a, b) => b.swingPawns - a.swingPawns)
    .slice(0, take);
}

/** The player's local calendar day key (`2026-12-01`), UTC when unusable. */
export function localDayKey(date: Date, timezone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const get = (type: string) =>
      parts.find((part) => part.type === type)?.value ?? '';
    return `${get('year')}-${get('month')}-${get('day')}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}
