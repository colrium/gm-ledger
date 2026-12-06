import { BadRequestException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { AdminService } from './admin.service';

/**
 * Live probe for the serialized last-admin invariant. Runs only when
 * `DATABASE_URL` points at a reachable Postgres (Jest does not load
 * `.env`, so run it with `DATABASE_URL=... npx jest admin.integration`);
 * skipped otherwise.
 *
 * The invariant is global, so the test parks the database's existing
 * admins as users for its run and restores them afterwards.
 */
const databaseUrl = process.env.DATABASE_URL;

(databaseUrl ? describe : describe.skip)(
  'AdminService last-admin serialization (integration)',
  () => {
    const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
    const service = new AdminService(prisma as unknown as PrismaService);
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const firstUsername = `admin-one-${suffix}`;
    const secondUsername = `admin-two-${suffix}`;
    let first: string;
    let second: string;
    let parked: string[] = [];

    beforeAll(async () => {
      parked = (
        await prisma.user.findMany({
          where: { role: 'ADMIN', disabled: false },
          select: { id: true },
        })
      ).map((user) => user.id);
      await prisma.user.updateMany({
        where: { id: { in: parked } },
        data: { role: 'USER' },
      });
      first = (
        await prisma.user.create({
          data: { username: firstUsername, role: 'ADMIN' },
        })
      ).id;
      second = (
        await prisma.user.create({
          data: { username: secondUsername, role: 'ADMIN' },
        })
      ).id;
    });

    afterAll(async () => {
      await prisma.user.deleteMany({ where: { id: { in: [first, second] } } });
      await prisma.user.updateMany({
        where: { id: { in: parked } },
        data: { role: 'ADMIN' },
      });
      await prisma.$disconnect();
    });

    it('leaves exactly one admin when two demote each other at once', async () => {
      const outcomes = await Promise.allSettled([
        service.update(first, second, { role: 'USER' }),
        service.update(second, first, { role: 'USER' }),
      ]);

      expect(
        outcomes.filter((outcome) => outcome.status === 'fulfilled'),
      ).toHaveLength(1);
      const rejected = outcomes.find(
        (outcome) => outcome.status === 'rejected',
      ) as PromiseRejectedResult | undefined;
      expect(rejected?.reason).toBeInstanceOf(BadRequestException);

      const admins = await prisma.user.count({
        where: { id: { in: [first, second] }, role: 'ADMIN' },
      });
      expect(admins).toBe(1);
    });
  },
);
