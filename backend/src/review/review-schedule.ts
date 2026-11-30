/**
 * SM-2, deliberately small: a pass multiplies the interval by the ease factor
 * (which rises slowly), a fail resets the interval to one day and remembers the
 * lapse. No fractions of days and no per-day clock, so a card can never become
 * due twice in one sitting.
 */

export const EASE_DEFAULT = 2.5;
export const EASE_MIN = 1.3;
export const EASE_MAX = 3.0;
export const PASS_EASE_STEP = 0.1;
export const FAIL_EASE_STEP = 0.2;

export interface ScheduleState {
  interval: number;
  ease: number;
  lapses: number;
  reps: number;
}

export interface ScheduleResult extends ScheduleState {
  dueAt: Date;
}

const round1 = (value: number) => Math.round(value * 10) / 10;

/** Next state and due date after one attempt. */
export function schedule(
  state: ScheduleState,
  passed: boolean,
  now: Date = new Date(),
): ScheduleResult {
  let interval: number;
  let ease: number;
  let lapses = state.lapses;
  let reps: number;

  if (passed) {
    ease = Math.min(EASE_MAX, round1(state.ease + PASS_EASE_STEP));
    interval = Math.max(1, Math.round(state.interval * ease));
    reps = state.reps + 1;
  } else {
    ease = Math.max(EASE_MIN, round1(state.ease - FAIL_EASE_STEP));
    interval = 1;
    lapses = state.lapses + 1;
    reps = 0;
  }

  return {
    interval,
    ease,
    lapses,
    reps,
    dueAt: new Date(now.getTime() + interval * 86_400_000),
  };
}
