import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { GamesService } from './games.service';
import type { PrismaService } from '../prisma/prisma.service';

const ACCOUNT = {
  id: 'acc_1',
  userId: 'user_1',
  platform: 'LICHESS' as const,
  username: 'anna',
  externalId: '42',
  lichessToken: 'lip_secret',
  lastSyncAt: null,
  lastSyncExternalId: null,
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-01'),
};

const GAME = {
  id: 'game_1',
  pgn: '[Event "x"]\n\n1. e4 *',
  account: ACCOUNT,
  analysis: null,
};

function row(id: string, playedAt: Date | null) {
  return {
    id,
    playedAt,
    createdAt: playedAt ?? new Date('2026-01-01'),
    analysis: null,
  };
}

function makeListService(rows: unknown[]) {
  const prisma = {
    game: { findMany: jest.fn().mockResolvedValue(rows) },
  };
  return {
    service: new GamesService(prisma as unknown as PrismaService),
    findMany: prisma.game.findMany,
  };
}

function whereOf(findMany: jest.Mock): Record<string, unknown> {
  return findMany.mock.calls[0][0].where as Record<string, unknown>;
}

/** All conditions as one flat list (`{ AND: [...] }`). */
function conditions(findMany: jest.Mock): Record<string, unknown>[] {
  return whereOf(findMany).AND as Record<string, unknown>[];
}

describe('GamesService.list', () => {
  it('reports each game\'s run state, not just completed analyses', async () => {
    const { service } = makeListService([
      {
        id: 'g1',
        playedAt: new Date('2026-11-01'),
        createdAt: new Date('2026-11-01'),
        analysis: {
          status: 'COMPLETED',
          accuracyWhite: 90,
          accuracyBlack: 80,
          moves: [
            { ply: 0, evalAfter: 0.3, classification: 'BEST' },
            { ply: 1, evalAfter: -0.4, classification: 'BLUNDER' },
            { ply: 2, evalAfter: 1.2, classification: 'GREAT' },
          ],
        },
      },
      {
        id: 'g2',
        playedAt: new Date('2026-10-01'),
        createdAt: new Date('2026-10-01'),
        analysis: { status: 'RUNNING', accuracyWhite: null, accuracyBlack: null },
      },
      {
        id: 'g3',
        playedAt: new Date('2026-09-01'),
        createdAt: new Date('2026-09-01'),
        analysis: null,
      },
    ]);

    const page = await service.list('user_1');

    expect(page.data[0]).toMatchObject({
      hasAnalysis: true,
      analysisStatus: 'COMPLETED',
      accuracyWhite: 90,
    });
    expect(page.data[1]).toMatchObject({
      hasAnalysis: false,
      analysisStatus: 'RUNNING',
    });
    expect(page.data[2]).toMatchObject({
      hasAnalysis: false,
      analysisStatus: null,
    });
  });

  it('carries the completed run evaluation series for the library graph', async () => {
    const { service } = makeListService([
      {
        id: 'g1',
        playedAt: new Date('2026-11-01'),
        createdAt: new Date('2026-11-01'),
        analysis: {
          status: 'COMPLETED',
          accuracyWhite: 90,
          accuracyBlack: 80,
          moves: [
            { ply: 0, evalAfter: 0.3, classification: 'BEST' },
            { ply: 1, evalAfter: -0.4, classification: 'BLUNDER' },
          ],
        },
      },
      {
        id: 'g2',
        playedAt: new Date('2026-10-01'),
        createdAt: new Date('2026-10-01'),
        // A re-run in flight must not serve a series, even if a stale join
        // still carried rows.
        analysis: {
          status: 'RUNNING',
          accuracyWhite: null,
          accuracyBlack: null,
          moves: [{ ply: 0, evalAfter: 9, classification: 'BEST' }],
        },
      },
    ]);

    const page = await service.list('user_1');

    expect(page.data[0].evalSeries).toEqual([0.3, -0.4]);
    expect(page.data[0].evalClassifications).toEqual(['BEST', 'BLUNDER']);
    expect(page.data[0]).not.toHaveProperty('analysis');
    expect(page.data[1].evalSeries).toBeNull();
    expect(page.data[1].evalClassifications).toBeNull();
  });

  it('always scopes to the caller, even without an accountId', async () => {
    const { service, findMany } = makeListService([]);

    await service.list('user_1');

    expect(conditions(findMany)).toContainEqual({
      account: { userId: 'user_1', purpose: 'SYNCED' },
    });
    expect(whereOf(findMany)).not.toHaveProperty('accountId');
  });

  it('adds an account scope only when one is requested', async () => {
    const { service, findMany } = makeListService([]);

    await service.list('user_1', { accountId: 'acc_1' });

    expect(conditions(findMany)).toContainEqual({ accountId: 'acc_1' });
    expect(conditions(findMany)).toContainEqual({
      account: { userId: 'user_1', purpose: 'SYNCED' },
    });
  });

  it('defaults to 20 rows by asking for 21 (take + 1)', async () => {
    const { service, findMany } = makeListService([]);

    await service.list('user_1');

    expect(findMany.mock.calls[0][0]).toMatchObject({
      take: 21,
      orderBy: [{ playedAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
    });
  });

  it('clamps an oversized take to 100 rows', async () => {
    const { service, findMany } = makeListService([]);

    await service.list('user_1', { take: 500 });

    expect(findMany.mock.calls[0][0].take).toBe(101);
  });

  it('applies the allowlisted filters in the database query', async () => {
    const { service, findMany } = makeListService([]);
    const since = new Date('2026-01-01');
    const until = new Date('2026-02-01');

    await service.list('user_1', {
      platform: 'LICHESS',
      timeClass: 'BLITZ',
      result: 'WIN',
      opening: "king's",
      since,
      until,
    });

    const all = conditions(findMany);
    expect(all).toContainEqual({ platform: 'LICHESS' });
    expect(all).toContainEqual({ timeClass: 'BLITZ' });
    expect(all).toContainEqual({ result: 'WIN' });
    expect(all).toContainEqual({
      openingName: { contains: "king's", mode: 'insensitive' },
    });
    expect(all).toContainEqual({ playedAt: { gte: since, lte: until } });
  });

  it('honours the ascending sort with undated games last', async () => {
    const { service, findMany } = makeListService([]);

    await service.list('user_1', { sort: 'playedAt', dir: 'asc' });

    expect(findMany.mock.calls[0][0].orderBy).toEqual([
      { playedAt: { sort: 'asc', nulls: 'last' } },
      { id: 'asc' },
    ]);
  });

  it('returns no cursor when the page is not full', async () => {
    const { service } = makeListService([row('g1', new Date('2026-01-02'))]);

    const page = await service.list('user_1');

    expect(page.data).toHaveLength(1);
    expect(page.nextCursor).toBeNull();
  });

  it('returns 20 rows and a cursor pointing at the last one', async () => {
    const rows = Array.from({ length: 21 }, (_, i) =>
      row(`g${String(i).padStart(2, '0')}`, new Date(2026, 0, 21 - i)),
    );
    const { service } = makeListService(rows);

    const page = await service.list('user_1');

    expect(page.data).toHaveLength(20);
    const token = JSON.parse(
      Buffer.from(page.nextCursor!, 'base64url').toString('utf8'),
    ) as { v: string; id: string; s: string; d: string };
    expect(token).toEqual({
      v: new Date(2026, 0, 2).toISOString(),
      id: 'g19',
      s: 'playedAt',
      d: 'desc',
    });
  });

  it('continues from a cursor with a keyset predicate, not an offset', async () => {
    const rows = Array.from({ length: 21 }, (_, i) =>
      row(`g${String(i).padStart(2, '0')}`, new Date(2026, 0, 21 - i)),
    );
    const first = makeListService(rows);
    const page = await first.service.list('user_1');

    const second = makeListService([row('g20', new Date(2026, 0, 1))]);
    await second.service.list('user_1', { cursor: page.nextCursor! });

    const cursorWhere = conditions(second.findMany).at(-1);
    expect(cursorWhere).toEqual({
      OR: [
        { playedAt: { lt: new Date(2026, 0, 2) } },
        { playedAt: new Date(2026, 0, 2), id: { lt: 'g19' } },
        { playedAt: null },
      ],
    });
    expect(second.findMany.mock.calls[0][0]).not.toHaveProperty('skip');
  });

  it('continues past undated games without repeating them', async () => {
    const rows = Array.from({ length: 21 }, (_, i) =>
      row(`n${String(i).padStart(2, '0')}`, null),
    );
    const first = makeListService(rows);
    const page = await first.service.list('user_1');
    const token = JSON.parse(
      Buffer.from(page.nextCursor!, 'base64url').toString('utf8'),
    ) as { v: string | null; id: string };
    expect(token.v).toBeNull();

    const second = makeListService([]);
    await second.service.list('user_1', { cursor: page.nextCursor! });

    expect(conditions(second.findMany).at(-1)).toEqual({
      playedAt: null,
      id: { lt: 'n19' },
    });
  });

  it('includes undated games after a dated page when ascending', async () => {
    const { service } = makeListService([
      row('g1', new Date('2026-01-01')),
      row('g2', new Date('2026-01-02')),
    ]);

    const page = await service.list('user_1', { dir: 'asc', take: 1 });
    expect(page.data).toHaveLength(1);
    expect(page.nextCursor).not.toBeNull();

    const next = makeListService([]);
    await next.service.list('user_1', { dir: 'asc', cursor: page.nextCursor! });

    expect(conditions(next.findMany).at(-1)).toEqual({
      OR: [
        { playedAt: { gt: new Date('2026-01-01') } },
        { playedAt: new Date('2026-01-01'), id: { gt: 'g1' } },
        { playedAt: null },
      ],
    });
  });

  it('rejects a malformed cursor with a 400', async () => {
    const { service } = makeListService([]);

    await expect(
      service.list('user_1', { cursor: 'not-a-token' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a cursor issued for another sort direction', async () => {
    const rows = Array.from({ length: 21 }, (_, i) =>
      row(`g${String(i).padStart(2, '0')}`, new Date(2026, 0, 21 - i)),
    );
    const first = makeListService(rows);
    const page = await first.service.list('user_1');

    const second = makeListService([]);
    await expect(
      second.service.list('user_1', { dir: 'asc', cursor: page.nextCursor! }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('GamesService.findOne (response shape)', () => {
  function makeService(rowValue: unknown = GAME) {
    const prisma = {
      game: { findUnique: jest.fn().mockResolvedValue(rowValue) },
    };
    return new GamesService(prisma as unknown as PrismaService);
  }

  it('never returns the linked account token', async () => {
    const game = await makeService().findOne('game_1', 'user_1');
    expect(game.account).not.toHaveProperty('lichessToken');
    expect(game.account.username).toBe('anna');
    expect(game.id).toBe('game_1');
  });

  it('still rejects a game owned by another user', async () => {
    await expect(makeService().findOne('game_1', 'user_2')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
