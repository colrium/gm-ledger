import { ProgressService } from './progress.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { CoachingService } from './coaching.service';
import type { DashboardService } from './dashboard.service';

type CoachingStub = Pick<CoachingService, 'invalidate' | 'ensureBootstrapGoals'>;

function makeService(
  overrides: Record<string, unknown> = {},
  coachingOverrides: Partial<Record<keyof CoachingStub, jest.Mock>> = {},
) {
  const upsert = jest.fn().mockResolvedValue({});
  const prisma = {
    platformAccount: {
      findMany: jest.fn().mockResolvedValue([{ username: 'anna' }]),
    },
    game: { findMany: jest.fn().mockResolvedValue([]) },
    user: {
      findUnique: jest.fn().mockResolvedValue({ timezone: 'UTC' }),
    },
    progressSnapshot: {
      upsert,
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    ...overrides,
  };
  const coaching = {
    invalidate: jest.fn(),
    ensureBootstrapGoals: jest.fn().mockResolvedValue(0),
    ...coachingOverrides,
  };
  return {
    service: new ProgressService(
      prisma as unknown as PrismaService,
      coaching as unknown as CoachingService,
      { invalidate: jest.fn() } as unknown as DashboardService,
    ),
    prisma,
    upsert,
    coaching,
  };
}

const onDay = (day: string) => new Date(`${day}T12:00:00.000Z`);
const today = () => new Date().toISOString().slice(0, 10);

/** A game as `loadArchive` returns it; `day` null leaves `playedAt` unset. */
function game(day: string | null, acc: number | null = null, result = 'WIN') {
  return {
    playedAt: day ? onDay(day) : null,
    result,
    whiteUsername: 'anna',
    blackUsername: 'bob',
    analysis:
      acc === null
        ? null
        : {
            accuracyWhite: acc,
            accuracyBlack: 60,
            blunderCount: 1,
            mistakeCount: 0,
            inaccuracyCount: 0,
          },
  };
}

function created(upsert: jest.Mock, call: number) {
  return (
    upsert.mock.calls[call][0] as {
      create: {
        date: Date;
        gamesPlayed: number;
        winRate?: number;
        averageAccuracy?: number;
      };
    }
  ).create;
}

describe('ProgressService.recordSnapshotForUser', () => {
  it('does not write a row for a day with no games', async () => {
    const { service, upsert, prisma } = makeService();

    await expect(service.recordSnapshotForUser('user_1')).resolves.toBeNull();

    expect(upsert).not.toHaveBeenCalled();
    // A zero-game row from an older pass is cleared instead of left behind.
    expect(prisma.progressSnapshot.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'user_1', date: expect.any(Date), gamesPlayed: 0 },
    });
  });

  it("records today's row from today's games only", async () => {
    const findMany = jest.fn().mockResolvedValue([game(today()), game(today())]);
    const { service, upsert } = makeService({ game: { findMany } });

    await service.recordSnapshotForUser('user_1');

    expect(created(upsert, 0)).toMatchObject({ gamesPlayed: 2 });
    expect(created(upsert, 0).date.toISOString()).toBe(
      `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`,
    );
    // The day is scoped in the query (a timezone-safe window), not by loading
    // the whole archive.
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          playedAt: expect.objectContaining({ gte: expect.any(Date) }),
        }),
      }),
    );
  });
});

describe('ProgressService.timeline', () => {
  it('reads the newest rows and returns them oldest first', async () => {
    const findMany = jest.fn().mockResolvedValue([
      { date: new Date('2026-11-29T00:00:00Z') },
      { date: new Date('2026-11-28T00:00:00Z') },
    ]);
    const { service } = makeService({ progressSnapshot: { findMany } });

    const rows = await service.timeline('user_1', 90);

    expect(findMany).toHaveBeenCalledWith({
      where: { userId: 'user_1' },
      orderBy: { date: 'desc' },
      take: 90,
    });
    expect(rows.map((r) => r.date.toISOString().slice(0, 10))).toEqual([
      '2026-11-28',
      '2026-11-29',
    ]);
  });
});

describe('ProgressService.backfillSnapshots', () => {
  it("writes one row per UTC day using that day's games", async () => {
    const upsert = jest.fn().mockResolvedValue({});
    const findMany = jest.fn().mockResolvedValue([
      game('2026-11-01', 90),
      { ...game('2026-11-01', 60, 'LOSS') },
      game('2026-11-03'),
      game(null),
    ]);
    const { service } = makeService({
      game: { findMany },
      progressSnapshot: { upsert },
    });

    await expect(service.backfillSnapshots('user_1')).resolves.toEqual({
      days: 2,
    });

    expect(upsert.mock.calls.map((_, i) => created(upsert, i).date.toISOString())).toEqual([
      '2026-11-01T00:00:00.000Z',
      '2026-11-03T00:00:00.000Z',
    ]);
    // Anna was White in one game (90) and Black in the other (60).
    expect(created(upsert, 0)).toMatchObject({ gamesPlayed: 2, winRate: 50 });
    expect(created(upsert, 0).averageAccuracy).toBeCloseTo(75);
    expect(created(upsert, 1)).toMatchObject({ gamesPlayed: 1, winRate: 100 });
    // null, not undefined: a rebuilt day must clear a value it no longer has.
    expect(created(upsert, 1).averageAccuracy).toBeNull();
  });

  it('is idempotent: a second run rewrites the same day', async () => {
    const upsert = jest.fn().mockResolvedValue({});
    const findMany = jest.fn().mockResolvedValue([game('2026-11-02', null, 'DRAW')]);
    const { service } = makeService({
      game: { findMany },
      progressSnapshot: { upsert },
    });

    await service.backfillSnapshots('user_1');
    await service.backfillSnapshots('user_1');

    expect(upsert).toHaveBeenCalledTimes(2);
    expect(
      upsert.mock.calls.map((_, i) => created(upsert, i).date.toISOString()),
    ).toEqual(['2026-11-02T00:00:00.000Z', '2026-11-02T00:00:00.000Z']);
  });
});

describe('ProgressService.snapshotAfterChange', () => {
  const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

  /** Gate each snapshot write, so a change can arrive mid-rollup. */
  function gatedWrites() {
    const gates: Array<() => void> = [];
    const upsert = jest.fn(
      () =>
        new Promise<object>((resolve) => {
          gates.push(() => resolve({}));
        }),
    );
    return { upsert, gates };
  }

  it('rebuilds the affected day when a game lands mid-rollup', async () => {
    const { upsert, gates } = gatedWrites();
    // The first pass sees one game; the analysis completing during its write
    // belongs to a day that the follow-up pass re-reads.
    const findMany = jest
      .fn()
      .mockResolvedValueOnce([game(today())])
      .mockResolvedValue([game(today()), game(today())]);
    const { service } = makeService({
      game: { findMany },
      progressSnapshot: { upsert },
    });

    const first = service.snapshotAfterChange('user_1');
    await flush();
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(created(upsert, 0).gamesPlayed).toBe(1);

    const second = service.snapshotAfterChange('user_1');
    gates[0]();
    await flush();

    expect(upsert).toHaveBeenCalledTimes(2);
    expect(created(upsert, 1).gamesPlayed).toBe(2);

    gates[1]();
    await Promise.all([first, second]);
    expect(upsert).toHaveBeenCalledTimes(2);
  });

  it('rebuilds only the analysed day when one is supplied', async () => {
    const playedAt = new Date('2026-11-01T12:30:00.000Z');
    const findMany = jest.fn().mockResolvedValue([game('2026-11-01')]);
    const { service, upsert } = makeService({ game: { findMany } });

    await service.snapshotAfterChange('user_1', playedAt);

    expect(upsert).toHaveBeenCalledTimes(1);
    expect(created(upsert, 0).date.toISOString()).toBe(
      '2026-11-01T00:00:00.000Z',
    );
    // The archive is never loaded: one local day's window is queried, then
    // filtered to the player's own calendar day.
    expect(findMany.mock.calls[0][0].where.playedAt).toEqual({
      gte: new Date('2026-10-31T10:00:00.000Z'),
      lt: new Date('2026-11-02T14:00:00.000Z'),
    });
  });

  it('widens two different queued days to one full rebuild', async () => {
    const { upsert, gates } = gatedWrites();
    const findMany = jest
      .fn()
      // day A first, then the whole archive on the follow-up pass
      .mockResolvedValueOnce([game('2026-11-01')])
      .mockResolvedValue([game('2026-11-01'), game('2026-11-02')]);
    const { service } = makeService({
      game: { findMany },
      progressSnapshot: { upsert },
    });

    const first = service.snapshotAfterChange(
      'user_1',
      new Date('2026-11-01T12:00:00.000Z'),
    );
    await flush();
    expect(upsert).toHaveBeenCalledTimes(1);

    // A second trigger only needs its own day: the pass already wrote 11-01.
    const second = service.snapshotAfterChange(
      'user_1',
      new Date('2026-11-02T12:00:00.000Z'),
    );
    // A third, different day cannot share that follow-up, so it widens to the
    // whole archive rather than losing one of the two days.
    const third = service.snapshotAfterChange(
      'user_1',
      new Date('2026-11-03T12:00:00.000Z'),
    );
    gates[0]();
    await flush();

    // Both days are written by the widened pass.
    expect(upsert).toHaveBeenCalledTimes(2);
    expect(created(upsert, 1).date.toISOString()).toBe(
      '2026-11-01T00:00:00.000Z',
    );
    gates[1]();
    await flush();
    expect(upsert).toHaveBeenCalledTimes(3);
    expect(created(upsert, 2).date.toISOString()).toBe(
      '2026-11-02T00:00:00.000Z',
    );

    gates[2]();
    await Promise.all([first, second, third]);
    expect(upsert).toHaveBeenCalledTimes(3);
  });

  it('turns a burst of mid-run changes into one follow-up pass', async () => {
    const { upsert, gates } = gatedWrites();
    const findMany = jest.fn().mockResolvedValue([game(today())]);
    const { service } = makeService({
      game: { findMany },
      progressSnapshot: { upsert },
    });

    const first = service.snapshotAfterChange('user_1');
    await flush();
    const burst = [1, 2, 3].map(() => service.snapshotAfterChange('user_1'));
    gates[0]();
    await flush();
    expect(upsert).toHaveBeenCalledTimes(2);

    gates[1]();
    await Promise.all([first, ...burst]);
    expect(upsert).toHaveBeenCalledTimes(2);
  });

  it('still writes the queued pass when the in-flight write fails', async () => {
    const upsert = jest
      .fn()
      .mockRejectedValueOnce(new Error('db down'))
      .mockResolvedValue({});
    const findMany = jest.fn().mockResolvedValue([game(today())]);
    const { service } = makeService({
      game: { findMany },
      progressSnapshot: { upsert },
    });

    const first = service.snapshotAfterChange('user_1');
    const second = service.snapshotAfterChange('user_1');

    await expect(Promise.all([first, second])).resolves.toBeDefined();
    expect(upsert).toHaveBeenCalledTimes(2);
  });

  it('starts a fresh run once the previous one settled', async () => {
    const findMany = jest.fn().mockResolvedValue([game(today())]);
    const { service, upsert } = makeService({ game: { findMany } });

    await service.snapshotAfterChange('user_1');
    await service.snapshotAfterChange('user_1');

    expect(upsert).toHaveBeenCalledTimes(2);
  });

  it('drops the cached coaching report and bootstraps goals after a rollup', async () => {
    const { service, coaching } = makeService();

    await service.snapshotAfterChange('user_1');

    expect(coaching.invalidate).toHaveBeenCalledWith('user_1');
    expect(coaching.ensureBootstrapGoals).toHaveBeenCalledWith('user_1');
  });

  it('keeps the snapshot successful when goal bootstrapping fails', async () => {
    const { service, coaching } = makeService(
      {},
      { ensureBootstrapGoals: jest.fn().mockRejectedValue(new Error('boom')) },
    );

    await expect(service.snapshotAfterChange('user_1')).resolves.toBeUndefined();
    expect(coaching.invalidate).toHaveBeenCalledTimes(1);
  });

  it('swallows failures so the analysis that triggered it still succeeds', async () => {
    const { service } = makeService({
      platformAccount: {
        findMany: jest.fn().mockRejectedValue(new Error('db down')),
      },
    });

    await expect(service.snapshotAfterChange('user_1')).resolves.toBeUndefined();
  });
});
