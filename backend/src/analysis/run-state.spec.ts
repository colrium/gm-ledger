import { STALE_RUN_MS, isStaleRun } from './run-state';

describe('isStaleRun', () => {
  const now = Date.parse('2026-11-29T12:00:00.000Z');

  it('only ages PENDING and RUNNING rows', () => {
    const old = new Date(now - STALE_RUN_MS - 1);
    expect(isStaleRun('COMPLETED', old, now)).toBe(false);
    expect(isStaleRun('FAILED', old, now)).toBe(false);
    expect(isStaleRun('RUNNING', old, now)).toBe(true);
    expect(isStaleRun('PENDING', old, now)).toBe(true);
  });

  it('keeps a run inside the budget alive', () => {
    expect(
      isStaleRun('RUNNING', new Date(now - STALE_RUN_MS + 1_000), now),
    ).toBe(false);
    // Exactly at the boundary is still inside the budget.
    expect(isStaleRun('RUNNING', new Date(now - STALE_RUN_MS), now)).toBe(
      false,
    );
  });

  it('accepts ISO strings and ignores an unparseable timestamp', () => {
    expect(
      isStaleRun('RUNNING', new Date(now - STALE_RUN_MS - 1).toISOString(), now),
    ).toBe(true);
    expect(isStaleRun('RUNNING', 'not-a-date', now)).toBe(false);
  });
});
