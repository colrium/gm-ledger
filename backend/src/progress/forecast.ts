/**
 * Rating forecast ("Road to 1400"). Pure linear trend over stored snapshots.
 * The projection is only offered when the trend is measurable: two points,
 * a positive slope and a target above the latest rating.
 */

export interface ForecastPoint {
  date: string;
  rating: number;
}

export interface RatingForecast {
  /** The target rating asked for. */
  target: number;
  /** Latest measured rating, null when there is no reading. */
  current: number | null;
  /** Pawns per week are ratings per week here; positive means improving. */
  slopePerWeek: number;
  /** Days from the latest point to the target; null when not reachable. */
  daysToTarget: number | null;
  /** ISO date of the projected crossing; null when not reachable. */
  projectedDate: string | null;
  /** Least-squares fit quality, 0..1. Low values are labelled as a guess. */
  fit: number;
  points: ForecastPoint[];
  /** Plain reason when no projection is possible. */
  reason: string | null;
}

const DAY_MS = 86_400_000;
/** Below this many readings a trend line is not a trend. */
export const MIN_FORECAST_POINTS = 3;
/** A positive but tiny slope projects so far out that the date is noise. */
const MIN_SLOPE_PER_WEEK = 1;
/** Projections further than this are reported as "no date yet". */
const MAX_DAYS = 3 * 365;

/** Keep one reading per calendar day: the latest of that day wins. */
export function dailyPoints(points: ForecastPoint[]): ForecastPoint[] {
  const byDay = new Map<string, ForecastPoint>();
  for (const point of points) {
    if (!Number.isFinite(point.rating) || point.rating <= 0) continue;
    const day = point.date.slice(0, 10);
    const existing = byDay.get(day);
    if (!existing || point.date > existing.date) byDay.set(day, point);
  }
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Least-squares line through the points, x in days from the first point. */
function fitLine(points: ForecastPoint[]): {
  slopePerDay: number;
  intercept: number;
  fit: number;
} | null {
  if (points.length < 2) return null;
  const t0 = Date.parse(points[0].date);
  const xs = points.map((p) => (Date.parse(p.date) - t0) / DAY_MS);
  const ys = points.map((p) => p.rating);
  const n = xs.length;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i] - meanX) ** 2;
    sxy += (xs[i] - meanX) * (ys[i] - meanY);
  }
  // All snapshots on one day: no time axis to fit.
  if (sxx === 0) return null;
  const slopePerDay = sxy / sxx;
  const intercept = meanY - slopePerDay * meanX;

  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < n; i++) {
    ssRes += (ys[i] - (intercept + slopePerDay * xs[i])) ** 2;
    ssTot += (ys[i] - meanY) ** 2;
  }
  const fit = ssTot === 0 ? 1 : Math.max(0, Math.min(1, 1 - ssRes / ssTot));
  return { slopePerDay, intercept, fit };
}

export function ratingForecast(
  rawPoints: ForecastPoint[],
  target: number,
  now: Date = new Date(),
): RatingForecast {
  const points = dailyPoints(rawPoints);
  const latest = points[points.length - 1] ?? null;
  const empty: RatingForecast = {
    target,
    current: latest?.rating ?? null,
    slopePerWeek: 0,
    daysToTarget: null,
    projectedDate: null,
    fit: 0,
    points,
    reason: null,
  };

  if (!latest) return { ...empty, reason: 'No rating is stored yet.' };
  if (latest.rating >= target) {
    return { ...empty, reason: null };
  }
  if (points.length < MIN_FORECAST_POINTS) {
    return {
      ...empty,
      reason: `At least ${MIN_FORECAST_POINTS} days of rating are needed for a trend.`,
    };
  }

  const line = fitLine(points);
  if (!line) {
    return { ...empty, reason: 'Your readings cover one day, so there is no trend yet.' };
  }
  // slopePerDay is a rate, so a week is seven days, not DAY_MS * 7.
  const slopePerWeek = Math.round(line.slopePerDay * 7 * 10) / 10;
  if (slopePerWeek < MIN_SLOPE_PER_WEEK) {
    return {
      ...empty,
      slopePerWeek,
      fit: Math.round(line.fit * 100) / 100,
      reason:
        slopePerWeek <= 0
          ? 'Your rating is not trending up in this window.'
          : 'Your trend is too flat to project a date.',
    };
  }

  const days = Math.round((target - latest.rating) / line.slopePerDay);
  if (!Number.isFinite(days) || days <= 0 || days > MAX_DAYS) {
    return {
      ...empty,
      slopePerWeek,
      fit: Math.round(line.fit * 100) / 100,
      reason: 'The trend projects further than three years out.',
    };
  }

  const projected = new Date(now.getTime() + days * DAY_MS);
  return {
    target,
    current: latest.rating,
    slopePerWeek,
    daysToTarget: days,
    projectedDate: projected.toISOString().slice(0, 10),
    fit: Math.round(line.fit * 100) / 100,
    points,
    reason: null,
  };
}
