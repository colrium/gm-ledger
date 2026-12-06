import { PrismaClient } from '@prisma/client';
import { GamesService } from './games.service';
import type { PrismaService } from '../prisma/prisma.service';

/**
 * Live probe for the user-scoped game stream. Runs only when `DATABASE_URL`
 * points at a reachable Postgres (Jest does not load `.env`, so run it with
 * `DATABASE_URL=... npx jest games.integration`); skipped otherwise.
 */
const databaseUrl = process.env.DATABASE_URL;

(databaseUrl ? describe : describe.skip)(
  'GamesService user-scoped pagination (integration)',
  () => {
    const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
    const service = new GamesService(prisma as unknown as PrismaService);
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const userA = `games-a-${suffix}`;
    const userB = `games-b-${suffix}`;
    let accountA: string;
    let accountB: string;

    beforeAll(async () => {
      const a = await prisma.user.create({ data: { username: userA } });
      const b = await prisma.user.create({ data: { username: userB } });
      accountA = (
        await prisma.platformAccount.create({
          data: {
            userId: a.id,
            scopeKey: a.id,
            platform: 'LICHESS',
            username: userA,
          },
        })
      ).id;
      accountB = (
        await prisma.platformAccount.create({
          data: {
            userId: b.id,
            scopeKey: b.id,
            platform: 'LICHESS',
            username: userB,
          },
        })
      ).id;

      const games = Array.from({ length: 25 }, (_, i) => ({
        accountId: accountA,
        platform: 'LICHESS' as const,
        externalId: `a-${i}`,
        pgn: '1. e4 *',
        playedAt: new Date(Date.UTC(2026, 0, 1 + i)),
      }));
      games.push(
        ...Array.from({ length: 25 }, (_, i) => ({
          accountId: accountB,
          platform: 'LICHESS' as const,
          externalId: `b-${i}`,
          pgn: '1. e4 *',
          playedAt: new Date(Date.UTC(2026, 0, 1 + i)),
        })),
      );
      await prisma.game.createMany({ data: games });
    });

    afterAll(async () => {
      await prisma.game.deleteMany({
        where: { accountId: { in: [accountA, accountB] } },
      });
      await prisma.platformAccount.deleteMany({
        where: { id: { in: [accountA, accountB] } },
      });
      await prisma.user.deleteMany({
        where: { username: { in: [userA, userB] } },
      });
      await prisma.$disconnect();
    });

    it('pages one user across 25 games without duplicates or leaks', async () => {
      const owner = await prisma.platformAccount.findUniqueOrThrow({
        where: { id: accountA },
        select: { userId: true },
      });
      const first = await service.list(owner.userId!);
      expect(first.data).toHaveLength(20);
      expect(first.nextCursor).not.toBeNull();

      const second = await service.list(owner.userId!, {
        cursor: first.nextCursor!,
      });
      expect(second.data).toHaveLength(5);
      expect(second.nextCursor).toBeNull();

      const all = [...first.data, ...second.data];
      expect(new Set(all.map((g) => g.id)).size).toBe(25);
      expect(all.every((g) => g.accountId === accountA)).toBe(true);
      // Newest first, stable order across the page boundary.
      expect(all.map((g) => g.externalId)).toEqual(
        Array.from({ length: 25 }, (_, i) => `a-${24 - i}`),
      );
    });

    it('never returns another user\'s games', async () => {
      const owner = await prisma.platformAccount.findUniqueOrThrow({
        where: { id: accountA },
        select: { userId: true },
      });
      const page = await service.list(owner.userId!, { take: 100 });
      expect(page.data).toHaveLength(25);
      expect(page.data.every((g) => g.accountId === accountA)).toBe(true);

      const filtered = await service.list(owner.userId!, {
        accountId: accountB,
      });
      expect(filtered.data).toHaveLength(0);
    });
  },
);
