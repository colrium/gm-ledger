/**
 * Lifecycle rules for a persisted `GameAnalysis` run.
 *
 * A row is written RUNNING before Stockfish starts, and only the process that
 * wrote it can finish it. If the API dies mid-run (restart, crash, kill), the
 * row stays RUNNING forever: every read then presents it as "in progress", the
 * UI polls a run nobody owns, and the game looks like it was never analysed.
 *
 * Any PENDING/RUNNING row older than this budget is therefore treated as
 * interrupted. 15 minutes is deliberately longer than the client's own
 * 10-minute run budget, so a live job is never aged out from under itself.
 */
export const STALE_RUN_MS = 15 * 60_000;

export function isStaleRun(
  status: string,
  updatedAt: Date | string,
  now: number = Date.now(),
): boolean {
  if (status !== 'PENDING' && status !== 'RUNNING') return false;
  const at =
    updatedAt instanceof Date ? updatedAt.getTime() : Date.parse(updatedAt);
  if (Number.isNaN(at)) return false;
  return now - at > STALE_RUN_MS;
}

/**
 * The columns that turn a dead PENDING/RUNNING row into an honest FAILED one.
 * Shared with the run's catch path so both write the same shape.
 */
export const FAILED_RUN_RESET = {
  status: 'FAILED' as const,
  accuracyWhite: null,
  accuracyBlack: null,
  ratingWhite: null,
  ratingBlack: null,
  blunderCount: 0,
  mistakeCount: 0,
  inaccuracyCount: 0,
  completedAt: null,
};
