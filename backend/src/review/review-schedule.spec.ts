import { EASE_MAX, EASE_MIN, schedule } from './review-schedule';

const NOW = new Date('2026-11-30T10:00:00.000Z');
const DAY = 86_400_000;

describe('schedule', () => {
  it('multiplies the interval on a pass and raises the ease slightly', () => {
    const next = schedule(
      { interval: 1, ease: 2.5, lapses: 0, reps: 0 },
      true,
      NOW,
    );
    expect(next).toMatchObject({ interval: 3, ease: 2.6, reps: 1, lapses: 0 });
    expect(next.dueAt.getTime()).toBe(NOW.getTime() + 3 * DAY);
  });

  it('keeps growing from the new interval', () => {
    const next = schedule(
      { interval: 3, ease: 2.6, lapses: 0, reps: 1 },
      true,
      NOW,
    );
    expect(next).toMatchObject({ interval: 8, ease: 2.7, reps: 2 });
  });

  it('resets to one day on a fail and counts the lapse', () => {
    const next = schedule(
      { interval: 8, ease: 2.7, lapses: 0, reps: 3 },
      false,
      NOW,
    );
    expect(next).toMatchObject({ interval: 1, ease: 2.5, lapses: 1, reps: 0 });
    expect(next.dueAt.getTime()).toBe(NOW.getTime() + DAY);
  });

  it('keeps the ease inside its bounds', () => {
    expect(
      schedule({ interval: 1, ease: EASE_MAX, lapses: 0, reps: 9 }, true, NOW)
        .ease,
    ).toBe(EASE_MAX);
    expect(
      schedule({ interval: 1, ease: EASE_MIN, lapses: 0, reps: 0 }, false, NOW)
        .ease,
    ).toBe(EASE_MIN);
  });
});
