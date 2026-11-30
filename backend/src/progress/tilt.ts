/**
 * Tilt detection over the player's own archive.
 *
 * Everything here is an association, not a cause: sessions are grouped by a
 * clock gap, buckets are compared with a two-proportion test, and a signal is
 * only reported when the sample is large enough and p is below 0.05.
 */

export const SESSION_GAP_MINUTES = 30;
/** Fewer sessions than this and nothing is reported, however the numbers look. */
export const MIN_SESSIONS = 30;
/** Games after this many consecutive losses are the "after losses" bucket. */
export const LOSS_STREAK = 2;
/** Two-proportion test threshold. */
export const SIGNIFICANCE = 0.05;
/** Decisive games a bucket needs before it is tested at all. */
export const MIN_BUCKET_GAMES = 8;
/** The fourth game of a session onward. */
export const SESSION_LENGTH_INDEX = 3;

export type TiltSignalId = 'after-losses' | 'session-length' | 'time-of-day';

export interface TiltGame {
  id: string;
  playedAt: Date;
  /** Player-perspective result (WIN/LOSS/DRAW). */
  result: string | null;
  /** Player accuracy for the game, when it has analysis. */
  accuracy: number | null;
}

export interface TiltSignal {
  id: TiltSignalId;
  title: string;
  detail: string;
  /** Decisive games in the bucket. */
  games: number;
  wins: number;
  /** Percent (0-100) within the bucket. */
  winRate: number;
  baselineWinRate: number;
  /** Percentage points versus the baseline; negative is worse. */
  delta: number;
  /** One-sided two-proportion p value for "this bucket is worse". */
  pValue: number;
  accuracy: number | null;
  baselineAccuracy: number | null;
  evidenceGameIds: string[];
}

export interface TiltReport {
  sessions: number;
  enoughSessions: boolean;
  games: number;
  baseline: { games: number; winRate: number | null; accuracy: number | null };
  signals: TiltSignal[];
  /** Strongest significant signal, or null. */
  finding: TiltSignal | null;
  timezone: string;
}

const round1 = (value: number) => Math.round(value * 10) / 10;

/** Games into sessions; a gap of `gapMinutes` or more starts a new one. */
export function buildSessions(
  games: TiltGame[],
  gapMinutes = SESSION_GAP_MINUTES,
): TiltGame[][] {
  const sorted = [...games].sort(
    (a, b) => a.playedAt.getTime() - b.playedAt.getTime(),
  );
  const sessions: TiltGame[][] = [];
  let current: TiltGame[] = [];
  let previous: number | null = null;
  for (const game of sorted) {
    const at = game.playedAt.getTime();
    if (
      previous !== null &&
      at - previous >= gapMinutes * 60_000 &&
      current.length > 0
    ) {
      sessions.push(current);
      current = [];
    }
    current.push(game);
    previous = at;
  }
  if (current.length > 0) sessions.push(current);
  return sessions;
}

/** Abramowitz-Stegun erf approximation (max error ~1.5e-7). */
function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) *
      t +
      0.254829592) *
      t *
      Math.exp(-ax * ax);
  return sign * y;
}

const normalCdf = (z: number) => 0.5 * (1 + erf(z / Math.SQRT2));

/**
 * One-sided two-proportion z-test: the probability of seeing a rate this low
 * if the bucket and the baseline shared one true rate. 1 when the bucket is not
 * worse, or when either side has no decisive games.
 */
export function lowerRatePValue(
  winsA: number,
  nA: number,
  winsB: number,
  nB: number,
): number {
  if (nA < 1 || nB < 1) return 1;
  const pooled = (winsA + winsB) / (nA + nB);
  if (pooled <= 0 || pooled >= 1) return 1;
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / nA + 1 / nB));
  if (se === 0) return 1;
  const z = (winsA / nA - winsB / nB) / se;
  if (z >= 0) return 1;
  return Math.min(1, Math.max(0, normalCdf(z)));
}

function decisive(games: TiltGame[]) {
  const wins = games.filter((game) => game.result === 'WIN').length;
  const losses = games.filter((game) => game.result === 'LOSS').length;
  return { wins, n: wins + losses };
}

function meanAccuracy(games: TiltGame[]): number | null {
  const values = games
    .map((game) => game.accuracy)
    .filter((value): value is number => value !== null && Number.isFinite(value));
  if (values.length === 0) return null;
  return round1(values.reduce((sum, value) => sum + value, 0) / values.length);
}

/** Local hour of an instant in an IANA zone; UTC when the zone is unusable. */
export function localHour(date: Date, timezone: string): number {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const raw = Number(parts.find((part) => part.type === 'hour')?.value ?? '0');
    if (!Number.isFinite(raw)) return date.getUTCHours();
    return raw === 24 ? 0 : raw;
  } catch {
    return date.getUTCHours();
  }
}

const HOUR_WINDOWS = [
  { id: 'night', label: 'night games (00:00-05:59)', from: 0, to: 6 },
  { id: 'morning', label: 'morning games (06:00-11:59)', from: 6, to: 12 },
  { id: 'afternoon', label: 'afternoon games (12:00-17:59)', from: 12, to: 18 },
  { id: 'evening', label: 'evening games (18:00-23:59)', from: 18, to: 24 },
] as const;

interface Baseline {
  wins: number;
  n: number;
  rate: number;
  accuracy: number | null;
}

function signalFor(
  id: TiltSignalId,
  bucket: TiltGame[],
  baseline: Baseline,
  copy: { title: string; subject: string },
): TiltSignal | null {
  const { wins, n } = decisive(bucket);
  if (n < MIN_BUCKET_GAMES) return null;
  const pValue = lowerRatePValue(wins, n, baseline.wins, baseline.n);
  if (pValue >= SIGNIFICANCE) return null;
  const rate = round1((wins / n) * 100);
  return {
    id,
    title: copy.title,
    detail:
      `You won ${wins} of ${n} ${copy.subject} (${rate}%), against ` +
      `${baseline.rate}% across ${baseline.n} decisive games. ` +
      `Two-proportion test: p=${Math.round(pValue * 1000) / 1000}.`,
    games: n,
    wins,
    winRate: rate,
    baselineWinRate: baseline.rate,
    delta: round1(rate - baseline.rate),
    pValue: Math.round(pValue * 10_000) / 10_000,
    accuracy: meanAccuracy(bucket),
    baselineAccuracy: baseline.accuracy,
    evidenceGameIds: bucket.slice(0, 5).map((game) => game.id),
  };
}

/**
 * Compare win rate after two consecutive losses, by game number in a session,
 * and by local hour window, against the player's overall baseline. The report
 * is empty below `minSessions`.
 */
export function analyzeTilt(
  games: TiltGame[],
  options: {
    timezone?: string;
    gapMinutes?: number;
    minSessions?: number;
  } = {},
): TiltReport {
  const timezone = options.timezone ?? 'UTC';
  const minSessions = options.minSessions ?? MIN_SESSIONS;
  const sessions = buildSessions(games, options.gapMinutes);

  const wins = games.filter((game) => game.result === 'WIN').length;
  const losses = games.filter((game) => game.result === 'LOSS').length;
  const decisiveGames = wins + losses;
  const baseline: Baseline = {
    wins,
    n: decisiveGames,
    rate: decisiveGames === 0 ? 0 : round1((wins / decisiveGames) * 100),
    accuracy: meanAccuracy(games),
  };

  const report: TiltReport = {
    sessions: sessions.length,
    enoughSessions: sessions.length >= minSessions,
    games: games.length,
    baseline: {
      games: decisiveGames,
      winRate: decisiveGames === 0 ? null : baseline.rate,
      accuracy: baseline.accuracy,
    },
    signals: [],
    finding: null,
    timezone,
  };
  if (!report.enoughSessions || decisiveGames === 0) return report;

  const signals: TiltSignal[] = [];

  // After two consecutive losses, inside the same session.
  const afterLosses: TiltGame[] = [];
  for (const session of sessions) {
    let streak = 0;
    for (const game of session) {
      if (streak >= LOSS_STREAK) afterLosses.push(game);
      streak = game.result === 'LOSS' ? streak + 1 : 0;
    }
  }
  const afterLossesSignal = signalFor(
    'after-losses',
    afterLosses,
    baseline,
    {
      title: 'Results after two losses are associated with a lower win rate',
      subject: 'games that followed two losses in the same session',
    },
  );
  if (afterLossesSignal) signals.push(afterLossesSignal);

  // The fourth game of a session onward.
  const lateGames = sessions.flatMap((session) =>
    session.slice(SESSION_LENGTH_INDEX),
  );
  const lateSignal = signalFor('session-length', lateGames, baseline, {
    title: 'The fourth game onward in a session is associated with a lower win rate',
    subject: 'games from the fourth of a session onward',
  });
  if (lateSignal) signals.push(lateSignal);

  // The weakest local-hour window, tested on its own.
  let worstWindow: (typeof HOUR_WINDOWS)[number] | null = null;
  let worstRate = Infinity;
  for (const window of HOUR_WINDOWS) {
    const bucket = games.filter((game) => {
      const hour = localHour(game.playedAt, timezone);
      return hour >= window.from && hour < window.to;
    });
    const { wins: w, n } = decisive(bucket);
    if (n < MIN_BUCKET_GAMES) continue;
    const rate = w / n;
    if (rate < worstRate) {
      worstRate = rate;
      worstWindow = window;
    }
  }
  if (worstWindow) {
    const bucket = games.filter((game) => {
      const hour = localHour(game.playedAt, timezone);
      return hour >= worstWindow!.from && hour < worstWindow!.to;
    });
    const windowSignal = signalFor('time-of-day', bucket, baseline, {
      title: `Playing ${worstWindow.label} is associated with a lower win rate`,
      subject: worstWindow.label,
    });
    if (windowSignal) signals.push(windowSignal);
  }

  signals.sort((a, b) => a.pValue - b.pValue || a.delta - b.delta);
  return { ...report, signals, finding: signals[0] ?? null };
}
