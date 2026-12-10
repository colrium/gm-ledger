/**
 * Weekly report facts (frontend Milestone 48). Every field is measured from
 * stored rows in a seven-day window. Nothing is estimated, and a week with no
 * games still reports its training counts honestly.
 */

export interface WeeklyGame {
  id: string;
  playedAt: Date | null;
  result: string | null;
  openingName: string | null;
  whiteUsername: string | null;
  blackUsername: string | null;
  whiteRating: number | null;
  blackRating: number | null;
  analysis: { accuracyWhite: number | null; accuracyBlack: number | null } | null;
}

export interface WeeklyTrainingRow {
  at: Date;
  count: number;
}

export interface WeeklyInput {
  from: Date;
  to: Date;
  games: WeeklyGame[];
  /** Player colour per game, resolved by the caller from linked usernames. */
  colorOf: (game: WeeklyGame) => 'w' | 'b' | null;
  puzzlesSolved: WeeklyTrainingRow[];
  reviewPasses: WeeklyTrainingRow[];
  bookPasses: WeeklyTrainingRow[];
  endgameAttempts: WeeklyTrainingRow[];
  /** Rating readings in the window, oldest first. */
  ratings: { date: string; rating: number }[];
  /** Consecutive days with any activity, ending on the report day. */
  streakDays: number;
}

export interface WeeklyReport {
  from: string;
  to: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  /** Percent over decisive games. */
  winRate: number | null;
  averageAccuracy: number | null;
  puzzlesSolved: number;
  reviewPasses: number;
  bookPasses: number;
  endgameAttempts: number;
  ratingStart: number | null;
  ratingEnd: number | null;
  ratingDelta: number | null;
  streakDays: number;
  /** The best game of the week by the player's own accuracy. */
  bestGame: {
    id: string;
    opening: string | null;
    accuracy: number;
    result: string | null;
  } | null;
  /** One-line facts the share card can print without inventing anything. */
  highlights: string[];
}

const round1 = (value: number) => Math.round(value * 10) / 10;

export function buildWeeklyReport(input: WeeklyInput): WeeklyReport {
  let wins = 0;
  let draws = 0;
  let losses = 0;
  let accuracySum = 0;
  let accuracyCount = 0;
  let best: WeeklyReport['bestGame'] = null;

  for (const game of input.games) {
    if (game.result === 'WIN') wins++;
    else if (game.result === 'DRAW') draws++;
    else if (game.result === 'LOSS') losses++;

    const color = input.colorOf(game);
    if (!color || !game.analysis) continue;
    const accuracy =
      color === 'w'
        ? game.analysis.accuracyWhite
        : game.analysis.accuracyBlack;
    if (accuracy === null || accuracy === undefined) continue;
    accuracySum += accuracy;
    accuracyCount++;
    if (!best || accuracy > best.accuracy) {
      best = {
        id: game.id,
        opening: game.openingName ?? null,
        accuracy: round1(accuracy),
        result: game.result,
      };
    }
  }

  const sum = (rows: WeeklyTrainingRow[]) =>
    rows.reduce((total, row) => total + row.count, 0);

  const ratings = input.ratings.filter(
    (row) => Number.isFinite(row.rating) && row.rating > 0,
  );
  const ratingStart = ratings[0]?.rating ?? null;
  const ratingEnd = ratings[ratings.length - 1]?.rating ?? null;
  const decisive = wins + losses;
  const winRate = decisive ? round1((wins / decisive) * 100) : null;
  const averageAccuracy = accuracyCount
    ? round1(accuracySum / accuracyCount)
    : null;

  const highlights: string[] = [];
  if (decisive > 0) {
    highlights.push(
      `${wins}W ${draws}D ${losses}L in ${input.games.length} game${input.games.length === 1 ? '' : 's'}`,
    );
  } else if (input.games.length > 0) {
    highlights.push(`${input.games.length} game${input.games.length === 1 ? '' : 's'} played`);
  }
  if (averageAccuracy !== null) {
    highlights.push(`${averageAccuracy}% average accuracy`);
  }
  if (ratingStart !== null && ratingEnd !== null && ratingEnd !== ratingStart) {
    const delta = ratingEnd - ratingStart;
    highlights.push(`${delta > 0 ? '+' : ''}${delta} rating`);
  }
  const training =
    sum(input.puzzlesSolved) +
    sum(input.reviewPasses) +
    sum(input.bookPasses) +
    sum(input.endgameAttempts);
  if (training > 0) highlights.push(`${training} training rep${training === 1 ? '' : 's'}`);
  if (input.streakDays > 1) highlights.push(`${input.streakDays}-day streak`);

  return {
    from: input.from.toISOString().slice(0, 10),
    to: input.to.toISOString().slice(0, 10),
    games: input.games.length,
    wins,
    draws,
    losses,
    winRate,
    averageAccuracy,
    puzzlesSolved: sum(input.puzzlesSolved),
    reviewPasses: sum(input.reviewPasses),
    bookPasses: sum(input.bookPasses),
    endgameAttempts: sum(input.endgameAttempts),
    ratingStart,
    ratingEnd,
    ratingDelta:
      ratingStart !== null && ratingEnd !== null ? ratingEnd - ratingStart : null,
    streakDays: input.streakDays,
    bestGame: best,
    highlights: highlights.slice(0, 4),
  };
}
