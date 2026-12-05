import { HttpException } from '@nestjs/common';
import {
  lockDuration,
  lockedMessage,
  LockoutService,
  MAX_FAILED_ATTEMPTS,
} from './lockout.service';

function makeService() {
  const loginAttempt = {
    findUnique: jest.fn<Promise<unknown>, [unknown]>(),
    upsert: jest.fn<Promise<{ failedCount: number }>, [unknown]>(),
    update: jest.fn<Promise<unknown>, [unknown]>().mockResolvedValue({}),
    deleteMany: jest
      .fn<Promise<{ count: number }>, [unknown]>()
      .mockResolvedValue({ count: 1 }),
  };
  const tx = { loginAttempt };
  const prisma = {
    ...tx,
    $transaction: jest.fn(
      async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
    ),
  };
  return {
    service: new LockoutService(prisma as never),
    prisma,
    loginAttempt,
  };
}

describe('login lockout policy', () => {
  it('locks from the fifth failure and doubles up to 15 minutes', () => {
    expect(lockDuration(MAX_FAILED_ATTEMPTS - 1)).toBe(0);
    expect(lockDuration(MAX_FAILED_ATTEMPTS)).toBe(30_000);
    expect(lockDuration(MAX_FAILED_ATTEMPTS + 1)).toBe(60_000);
    expect(lockDuration(MAX_FAILED_ATTEMPTS + 20)).toBe(15 * 60_000);
  });

  it('reports the wait in whole minutes, never zero', () => {
    const now = new Date('2026-12-05T10:00:00.000Z');
    expect(lockedMessage(new Date(now.getTime() + 30_000), now)).toBe(
      'Too many attempts. Try again in 1 minute.',
    );
    expect(lockedMessage(new Date(now.getTime() + 90_000), now)).toBe(
      'Too many attempts. Try again in 2 minutes.',
    );
  });
});

describe('LockoutService', () => {
  it('refuses a live lock with a 429 and passes an expired one', async () => {
    const { service, loginAttempt } = makeService();
    loginAttempt.findUnique.mockResolvedValueOnce({
      lockedUntil: new Date(Date.now() + 60_000),
    });

    await expect(service.assertUnlocked('rival')).rejects.toBeInstanceOf(
      HttpException,
    );

    loginAttempt.findUnique.mockResolvedValueOnce({
      lockedUntil: new Date(Date.now() - 60_000),
    });
    await expect(service.assertUnlocked('rival')).resolves.toBeUndefined();
  });

  it('counts a failure and stores no lock before the fifth', async () => {
    const { service, loginAttempt } = makeService();
    loginAttempt.upsert.mockResolvedValue({ failedCount: 1 });

    await service.fail('rival');

    expect(loginAttempt.upsert).toHaveBeenCalledWith({
      where: { username: 'rival' },
      create: { username: 'rival', failedCount: 1 },
      update: { failedCount: { increment: 1 } },
    });
    expect(loginAttempt.update).not.toHaveBeenCalled();
  });

  it('sets the lock date from the fifth failure', async () => {
    const { service, loginAttempt } = makeService();
    loginAttempt.upsert.mockResolvedValue({ failedCount: 5 });
    const now = new Date('2026-12-05T10:00:00.000Z');

    await service.fail('rival', now);

    expect(loginAttempt.update).toHaveBeenCalledWith({
      where: { username: 'rival' },
      data: { lockedUntil: new Date(now.getTime() + 30_000) },
    });
  });

  it('clears the row after a correct password', async () => {
    const { service, loginAttempt } = makeService();

    await service.clear('rival');

    expect(loginAttempt.deleteMany).toHaveBeenCalledWith({
      where: { username: 'rival' },
    });
  });

  it('prunes rows untouched for 30 days', async () => {
    const { service, loginAttempt } = makeService();
    const now = new Date('2026-12-05T10:00:00.000Z');

    await expect(service.prune(now)).resolves.toBe(1);

    expect(loginAttempt.deleteMany).toHaveBeenCalledWith({
      where: { updatedAt: { lt: new Date('2026-11-05T10:00:00.000Z') } },
    });
  });
});
