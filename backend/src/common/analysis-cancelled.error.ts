/**
 * Thrown when an analysis run is cancelled on purpose, so the failure path can
 * record CANCELLED instead of FAILED. Kept in `common` because both the queue
 * (which owns the abort signal) and the engine loop (which honours it) raise
 * or receive it.
 */
export class AnalysisCancelledError extends Error {
  constructor(message = 'Analysis was cancelled') {
    super(message);
    this.name = 'AnalysisCancelledError';
  }
}
