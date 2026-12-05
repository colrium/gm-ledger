import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';

/** Five failures lock the username; each further one doubles the wait. */
export const MAX_FAILED_ATTEMPTS = 5;
const BASE_LOCK_MS = 30_000;
const MAX_LOCK_MS = 15 * 60_000;
const STALE_ATTEMPT_MS = 30 * 24 * 60 * 60 * 1000;

/** How long the nth failure locks the username; 0 below the threshold. */
export function lockDuration(failedCount: number): number {
  if (failedCount < MAX_FAILED_ATTEMPTS) return 0;
  return Math.min(
    BASE_LOCK_MS * 2 ** (failedCount - MAX_FAILED_ATTEMPTS),
    MAX_LOCK_MS,
  );
}

/** The refusal, in whole minutes, so it never says "0 minutes". */
export function lockedMessage(until: Date, now = new Date()): string {
  const minutes = Math.max(
    1,
    Math.ceil((until.getTime() - now.getTime()) / 60_000),
  );
  return `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`;
}

/**
 * Failed sign-ins per submitted username, not per `User` row: an unknown
 * username must lock exactly like a real one, otherwise the lockout itself
 * reveals which accounts exist. Failures are counted before the hash check
 * and the lock is answered before it, so a locked username learns nothing.
 */
@Injectable()
export class LockoutService {
  private readonly logger = new Logger(LockoutService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Throw `429` while the username is locked; an expired lock passes. */
  async assertUnlocked(username: string, now = new Date()): Promise<void> {
    const row = await this.prisma.loginAttempt.findUnique({
      where: { username },
    });
    if (row?.lockedUntil && row.lockedUntil > now) {
      throw new HttpException(
        lockedMessage(row.lockedUntil, now),
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /** Count one failure, locking from the fifth; increments are serialized. */
  async fail(username: string, now = new Date()): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.loginAttempt.upsert({
        where: { username },
        create: { username, failedCount: 1 },
        update: { failedCount: { increment: 1 } },
      });
      const duration = lockDuration(row.failedCount);
      if (duration > 0) {
        await tx.loginAttempt.update({
          where: { username },
          data: { lockedUntil: new Date(now.getTime() + duration) },
        });
      }
    });
  }

  /** A correct password or recovery code starts the count over. */
  async clear(username: string): Promise<void> {
    await this.prisma.loginAttempt.deleteMany({ where: { username } });
  }

  /** Nightly: drop rows untouched for 30 days, so the table stays small. */
  @Cron(CronExpression.EVERY_DAY_AT_4AM)
  async prune(now = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - STALE_ATTEMPT_MS);
    const result = await this.prisma.loginAttempt.deleteMany({
      where: { updatedAt: { lt: cutoff } },
    });
    this.logger.log(`Pruned ${result.count} stale login attempt rows`);
    return result.count;
  }
}
