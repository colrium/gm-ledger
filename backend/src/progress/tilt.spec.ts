import {
  MIN_SESSIONS,
  analyzeTilt,
  buildSessions,
  hourReader,
  lowerRatePValue,
  type TiltGame,
} from './tilt';
import { buildWeaknesses } from './weaknesses';
import type { PatternReport } from './patterns.service';

const at = (day: number, minute: number) =>
  new Date(Date.UTC(2026, 10, 1 + day, 15, minute));

function session(day: number, results: string[]): TiltGame[] {
  return results.map((result, index) => ({
    id: `g${day}-${index}`,
    playedAt: at(day, index * 5),
    result,
    accuracy: result === 'WIN' ? 82 : 61,
  }));
}

describe('buildSessions', () => {
  it('keeps games under the 30 minute gap in one session', () => {
    expect(buildSessions(session(0, ['WIN', 'LOSS', 'WIN']))).toHaveLength(1);
  });

  it('starts a new session at a 30 minute gap', () => {
    const games: TiltGame[] = [
      { id: 'a', playedAt: at(0, 0), result: 'WIN', accuracy: null },
      { id: 'b', playedAt: at(0, 30), result: 'LOSS', accuracy: null },
    ];
    expect(buildSessions(games)).toHaveLength(2);
  });

  it('does not split a session that crosses midnight', () => {
    const games: TiltGame[] = [
      {
        id: 'a',
        playedAt: new Date('2026-11-30T23:55:00.000Z'),
        result: 'WIN',
        accuracy: null,
      },
      {
        id: 'b',
        playedAt: new Date('2026-12-01T00:05:00.000Z'),
        result: 'LOSS',
        accuracy: null,
      },
    ];
    expect(buildSessions(games)).toHaveLength(1);
  });
});

describe('lowerRatePValue', () => {
  it('is small for a clearly worse bucket', () => {
    expect(lowerRatePValue(0, 30, 30, 60)).toBeLessThan(0.001);
  });

  it('is 1 when the bucket is not worse', () => {
    expect(lowerRatePValue(30, 30, 30, 60)).toBe(1);
  });

  it('is 1 without decisive games on either side', () => {
    expect(lowerRatePValue(0, 0, 10, 20)).toBe(1);
    expect(lowerRatePValue(10, 20, 0, 0)).toBe(1);
  });
});

describe('hourReader', () => {
  it('reads the hour in the player’s zone', () => {
    const late = new Date('2026-11-30T22:30:00.000Z');
    expect(hourReader('Africa/Nairobi')(late)).toBe(1);
    expect(hourReader('UTC')(late)).toBe(22);
  });

  it('reads a series of dates, including local midnight', () => {
    const hourOf = hourReader('Africa/Nairobi');
    const hours = [
      '2026-11-30T22:30:00.000Z',
      '2026-12-01T09:00:00.000Z',
      '2026-12-01T21:15:00.000Z',
    ].map((iso) => hourOf(new Date(iso)));
    expect(hours).toEqual([1, 12, 0]);
  });

  it('falls back to UTC for an unusable zone', () => {
    expect(hourReader('Not/AZone')(new Date('2026-11-30T09:30:00.000Z'))).toBe(9);
  });
});

describe('analyzeTilt', () => {
  it('reports nothing below the session minimum', () => {
    const games = Array.from({ length: MIN_SESSIONS - 1 }, (_, day) =>
      session(day, ['WIN', 'WIN', 'LOSS', 'LOSS', 'LOSS', 'LOSS', 'LOSS']),
    ).flat();

    const report = analyzeTilt(games, { timezone: 'UTC' });

    expect(report.sessions).toBe(MIN_SESSIONS - 1);
    expect(report.enoughSessions).toBe(false);
    expect(report.signals).toEqual([]);
    expect(report.finding).toBeNull();
  });

  it('finds a significant drop after two losses and says "associated with"', () => {
    const games = Array.from({ length: MIN_SESSIONS }, (_, day) =>
      session(day, ['WIN', 'WIN', 'WIN', 'LOSS', 'LOSS', 'LOSS', 'LOSS']),
    ).flat();

    const report = analyzeTilt(games, { timezone: 'UTC' });

    expect(report.sessions).toBe(MIN_SESSIONS);
    expect(report.enoughSessions).toBe(true);
    expect(report.baseline.winRate).toBe(42.9);
    const finding = report.finding;
    expect(finding).not.toBeNull();
    expect(finding!.title).toContain('associated with');
    expect(finding!.detail).not.toContain('caused by');
    expect(finding!.pValue).toBeLessThan(0.05);
    expect(finding!.winRate).toBeLessThan(finding!.baselineWinRate);
    expect(finding!.evidenceGameIds.length).toBeGreaterThan(0);
    expect(report.signals.map((signal) => signal.id)).toContain('after-losses');
  });

  it('does not call a bucket tilt when it matches the baseline', () => {
    const games = Array.from({ length: MIN_SESSIONS }, (_, day) =>
      session(day, ['WIN', 'LOSS', 'WIN', 'LOSS', 'WIN', 'LOSS', 'WIN']),
    ).flat();

    const report = analyzeTilt(games, { timezone: 'UTC' });

    // "After two losses" never happens in this pattern, and the sessions are
    // balanced, so there is nothing to report.
    expect(report.finding).toBeNull();
  });

  it('needs enough decisive games inside a bucket, not just sessions', () => {
    const games = Array.from({ length: MIN_SESSIONS }, (_, day) => ({
      id: `solo-${day}`,
      playedAt: at(day, 0),
      result: day % 2 === 0 ? 'WIN' : 'LOSS',
      accuracy: null,
    }));

    const report = analyzeTilt(games, { timezone: 'UTC' });

    expect(report.enoughSessions).toBe(true);
    expect(report.signals).toEqual([]);
  });

  it('puts each game in exactly one local-hour window', () => {
    // 22:30 UTC is 01:30 in Nairobi, so the night window holds the losses and
    // the afternoon window (12:00 local) holds the wins.
    const games = Array.from({ length: MIN_SESSIONS }, (_, day) => [
      {
        id: `night-${day}`,
        playedAt: new Date(Date.UTC(2026, 10, 1 + day, 22, 30)),
        result: 'LOSS',
        accuracy: null,
      },
      {
        id: `afternoon-${day}`,
        playedAt: new Date(Date.UTC(2026, 10, 1 + day, 9, 0)),
        result: 'WIN',
        accuracy: null,
      },
    ]).flat();

    const report = analyzeTilt(games, { timezone: 'Africa/Nairobi' });
    const timeOfDay = report.signals.find(
      (signal) => signal.id === 'time-of-day',
    );

    expect(timeOfDay).toBeDefined();
    expect(timeOfDay!.title).toContain('night games (00:00-05:59)');
    expect(timeOfDay!.games).toBe(MIN_SESSIONS);
    expect(timeOfDay!.winRate).toBe(0);
  });
});

describe('tilt as a weakness', () => {
  it('becomes a tilt weakness with the stop-after-two-losses step', () => {
    const games = Array.from({ length: MIN_SESSIONS }, (_, day) =>
      session(day, ['WIN', 'WIN', 'WIN', 'LOSS', 'LOSS', 'LOSS', 'LOSS']),
    ).flat();
    const tilt = analyzeTilt(games, { timezone: 'UTC' });
    const report: PatternReport = {
      gamesAnalyzed: 1,
      blunderSquares: [],
      phaseProfile: [],
      openings: [],
      tilt,
    };

    const [weakness] = buildWeaknesses(report);

    expect(weakness).toMatchObject({ kind: 'tilt' });
    expect(weakness!.id.startsWith('tilt:')).toBe(true);
    expect(weakness!.coaching.practice).toContain('Stop after two losses');
    expect(weakness!.coaching.why).toContain('not proof of cause');
    expect(weakness!.evidence.sampleGameIds.length).toBeGreaterThan(0);
  });

  it('reports tilt even when no game has been analysed yet', () => {
    const games = Array.from({ length: MIN_SESSIONS }, (_, day) =>
      session(day, ['WIN', 'WIN', 'WIN', 'LOSS', 'LOSS', 'LOSS', 'LOSS']),
    ).flat();
    const report: PatternReport = {
      gamesAnalyzed: 0,
      blunderSquares: [],
      phaseProfile: [],
      openings: [],
      tilt: analyzeTilt(games, { timezone: 'UTC' }),
    };

    const weaknesses = buildWeaknesses(report);

    expect(weaknesses).toHaveLength(1);
    expect(weaknesses[0]!.kind).toBe('tilt');
  });

  it('adds nothing when the report has no finding', () => {
    const report: PatternReport = {
      gamesAnalyzed: 1,
      blunderSquares: [],
      phaseProfile: [],
      openings: [],
      tilt: analyzeTilt([], { timezone: 'UTC' }),
    };
    expect(buildWeaknesses(report)).toEqual([]);
  });
});
