import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { AdminService } from './admin.service';

type Role = 'USER' | 'ADMIN';

type Row = {
  id: string;
  username: string | null;
  email: string | null;
  name: string | null;
  role: Role;
  disabled: boolean;
  createdAt: Date;
  accounts: { _count: { games: number } }[];
};

type Target = {
  id: string;
  username: string | null;
  email: string | null;
  role: Role;
  disabled: boolean;
  deletedAt: Date | null;
};

function row(overrides: Partial<Row> = {}): Row {
  return {
    id: 'user-1',
    username: 'club-player',
    email: null,
    name: null,
    role: 'USER',
    disabled: false,
    createdAt: new Date('2026-12-01T10:00:00.000Z'),
    accounts: [{ _count: { games: 3 } }],
    ...overrides,
  };
}

function target(overrides: Partial<Target> = {}): Target {
  return {
    id: 'user-1',
    username: 'club-player',
    email: null,
    role: 'USER',
    disabled: false,
    deletedAt: null,
    ...overrides,
  };
}

function detailRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'user-1',
    username: 'club-player',
    email: 'club@example.com',
    name: null,
    role: 'USER',
    disabled: false,
    disabledReason: null,
    disabledAt: null,
    deletedAt: null,
    createdAt: new Date('2026-11-01T10:00:00.000Z'),
    lastLoginAt: new Date('2026-12-05T09:00:00.000Z'),
    accounts: [
      {
        id: 'acc-1',
        platform: 'CHESS_COM',
        username: 'club-player',
        _count: { games: 3 },
      },
    ],
    ...overrides,
  };
}

function auditRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'audit-1',
    actorId: 'admin-1',
    actorUsername: 'admin-login',
    action: 'DISABLED',
    targetId: 'user-1',
    targetUsername: 'club-player',
    details: { from: { role: 'USER', disabled: false } },
    createdAt: new Date('2026-12-05T10:00:00.000Z'),
    ...overrides,
  };
}

function makeService() {
  const prisma = {
    $executeRawUnsafe: jest.fn().mockResolvedValue(1),
    user: {
      findMany: jest.fn<Promise<Row[]>, [unknown]>(),
      findUnique: jest.fn<Promise<unknown>, [unknown]>(),
      findUniqueOrThrow: jest.fn<Promise<unknown>, [unknown]>(),
      update: jest.fn<Promise<Row>, [unknown]>(),
      delete: jest.fn<Promise<Row>, [unknown]>(),
      deleteMany: jest
        .fn<Promise<{ count: number }>, [unknown]>()
        .mockResolvedValue({ count: 0 }),
      count: jest.fn<Promise<number>, [unknown]>(),
    },
    adminAudit: {
      findMany: jest.fn<Promise<unknown[]>, [unknown]>(),
      create: jest.fn<Promise<unknown>, [unknown]>(),
    },
    gameAnalysis: {
      groupBy: jest.fn<Promise<unknown[]>, [unknown]>(),
    },
    coachingGoal: {
      groupBy: jest.fn<Promise<unknown[]>, [unknown]>(),
    },
    invite: {
      findMany: jest.fn<Promise<unknown[]>, [unknown]>(),
      findUnique: jest.fn<Promise<unknown>, [unknown]>(),
      create: jest.fn<Promise<unknown>, [unknown]>(),
      deleteMany: jest
        .fn<Promise<{ count: number }>, [unknown]>()
        .mockResolvedValue({ count: 1 }),
    },
  };
  const $transaction = jest.fn(
    async (
      input:
        | ((tx: typeof prisma) => Promise<unknown>)
        | Promise<unknown>[],
    ) => (typeof input === 'function' ? input(prisma) : Promise.all(input)),
  );
  const service = new AdminService({
    ...prisma,
    $transaction,
  } as unknown as PrismaService);
  return { service, prisma, $transaction };
}

describe('AdminService.list', () => {
  it('searches username, email and name with one insensitive OR', async () => {
    const { service, prisma } = makeService();
    prisma.user.findMany.mockResolvedValue([row()]);

    await service.list({ query: '  CLUB-PLAYER ' });

    const args = prisma.user.findMany.mock.calls[0][0] as {
      where: unknown;
      take: number;
    };
    expect(args.where).toEqual({
      AND: [
        { deletedAt: null },
        {
          OR: [
            { username: { contains: 'CLUB-PLAYER', mode: 'insensitive' } },
            { email: { contains: 'CLUB-PLAYER', mode: 'insensitive' } },
            { name: { contains: 'CLUB-PLAYER', mode: 'insensitive' } },
          ],
        },
      ],
    });
    expect(args.take).toBe(26);
  });

  it('returns a full page and a cursor pointing at its last row', async () => {
    const { service, prisma } = makeService();
    prisma.user.findMany.mockResolvedValue([
      row({ id: 'a' }),
      row({ id: 'b' }),
      row({ id: 'c' }),
    ]);

    const page = await service.list({ take: 2 });

    expect(page.data.map((user) => user.id)).toEqual(['a', 'b']);
    expect(page.data[0].gameCount).toBe(3);
    expect(page.nextCursor).not.toBeNull();
    const token = JSON.parse(
      Buffer.from(page.nextCursor!, 'base64url').toString('utf8'),
    ) as { id: string; createdAt: string };
    expect(token).toEqual({ id: 'b', createdAt: '2026-12-01T10:00:00.000Z' });
  });

  it('continues from a cursor with a keyset predicate, not an offset', async () => {
    const { service, prisma } = makeService();
    prisma.user.findMany.mockResolvedValue([row({ id: 'z' })]);
    const cursor = Buffer.from(
      JSON.stringify({ id: 'b', createdAt: '2026-12-01T10:00:00.000Z' }),
      'utf8',
    ).toString('base64url');

    const page = await service.list({ take: 2, cursor });

    expect(page.nextCursor).toBeNull();
    const args = prisma.user.findMany.mock.calls[0][0] as {
      where: { AND: Array<Record<string, unknown>> };
    };
    expect(args.where.AND.at(-1)).toEqual({
      OR: [
        { createdAt: { lt: new Date('2026-12-01T10:00:00.000Z') } },
        {
          createdAt: new Date('2026-12-01T10:00:00.000Z'),
          id: { lt: 'b' },
        },
      ],
    });
  });

  it('filters by status and role in the same page', async () => {
    const { service, prisma } = makeService();
    prisma.user.findMany.mockResolvedValue([row()]);

    await service.list({ status: 'archived', role: 'ADMIN' });

    const args = prisma.user.findMany.mock.calls[0][0] as {
      where: { AND: unknown[] };
    };
    expect(args.where.AND).toContainEqual({ deletedAt: { not: null } });
    expect(args.where.AND).toContainEqual({ role: 'ADMIN' });
  });

  it('rejects a malformed cursor with a 400', async () => {
    const { service, prisma } = makeService();

    await expect(
      service.list({ cursor: 'not-a-token' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.user.findMany).not.toHaveBeenCalled();
  });
});

describe('AdminService.update', () => {
  it('refuses an empty update rather than writing nothing', async () => {
    const { service, prisma } = makeService();

    await expect(service.update('user-1', 'admin-1', {})).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('refuses to change your own role', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue(target({ id: 'admin-1', role: 'ADMIN' }));

    await expect(
      service.update('admin-1', 'admin-1', { role: 'USER' }),
    ).rejects.toThrow('You cannot change your own role.');
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('refuses to disable your own account', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue(
      target({ id: 'admin-1', role: 'ADMIN' }),
    );

    await expect(
      service.update('admin-1', 'admin-1', { disabled: true }),
    ).rejects.toThrow('You cannot disable your own account.');
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('keeps the last active admin rather than demoting it', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue(target({ role: 'ADMIN' }));
    prisma.user.count.mockResolvedValue(0);

    await expect(
      service.update('user-1', 'admin-1', { role: 'USER' }),
    ).rejects.toThrow('Keep at least one active admin.');
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('demotes an admin while another active admin exists', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue(target({ role: 'ADMIN' }));
    prisma.user.count.mockResolvedValue(1);
    prisma.user.update.mockResolvedValue(row({ role: 'USER' }));

    const result = await service.update('user-1', 'admin-1', { role: 'USER' });

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      select: {
        id: true,
        username: true,
        email: true,
        role: true,
        disabled: true,
        deletedAt: true,
      },
    });
    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'user-1' },
        data: { role: 'USER' },
      }),
    );
    expect(result.role).toBe('USER');
  });

  it('disables a player and answers the updated summary', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue(target());
    prisma.user.count.mockResolvedValue(1);
    prisma.user.update.mockResolvedValue(row({ disabled: true }));

    const result = await service.update('user-1', 'admin-1', {
      disabled: true,
    });

    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ disabled: true }),
      }),
    );
    expect(result).toEqual({
      id: 'user-1',
      username: 'club-player',
      email: null,
      name: null,
      role: 'USER',
      disabled: true,
      createdAt: '2026-12-01T10:00:00.000Z',
      gameCount: 3,
    });
  });

  it('answers 404 for an unknown user', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(
      service.update('missing', 'admin-1', { disabled: true }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('stores the reason and an audit row when disabling', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique
      .mockResolvedValueOnce(target())
      .mockResolvedValueOnce({ username: 'admin-login' });
    prisma.user.count.mockResolvedValue(1);
    prisma.user.update.mockResolvedValue(row({ disabled: true }));

    await service.update('user-1', 'admin-1', {
      disabled: true,
      reason: ' Chargeback ',
    });

    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          disabled: true,
          disabledReason: 'Chargeback',
          disabledAt: expect.any(Date),
        },
      }),
    );
    expect(prisma.adminAudit.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: 'admin-1',
        actorUsername: 'admin-login',
        action: 'DISABLED',
        targetId: 'user-1',
        targetUsername: 'club-player',
        details: {
          from: { role: 'USER', disabled: false },
          to: { role: 'USER', disabled: true, reason: 'Chargeback' },
        },
      }),
    });
  });

  it('clears the reason and the date on a re-enable', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique
      .mockResolvedValueOnce(target({ disabled: true }))
      .mockResolvedValueOnce({ username: 'admin-login' });
    prisma.user.count.mockResolvedValue(1);
    prisma.user.update.mockResolvedValue(row());

    await service.update('user-1', 'admin-1', { disabled: false });

    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { disabled: false, disabledReason: null, disabledAt: null },
      }),
    );
    expect(prisma.adminAudit.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'ENABLED' }),
    });
  });

  it('refuses a reason when the account is not being disabled', async () => {
    const { service, prisma, $transaction } = makeService();

    await expect(
      service.update('user-1', 'admin-1', { role: 'USER', reason: 'Spam' }),
    ).rejects.toThrow('Send a reason only when disabling an account.');

    expect($transaction).not.toHaveBeenCalled();
    expect(prisma.adminAudit.create).not.toHaveBeenCalled();
  });

  it('writes no audit row when the last-admin invariant refuses', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue(target({ role: 'ADMIN' }));
    prisma.user.count.mockResolvedValue(0);

    await expect(
      service.update('user-1', 'admin-1', { disabled: true }),
    ).rejects.toThrow('Keep at least one active admin.');

    expect(prisma.adminAudit.create).not.toHaveBeenCalled();
  });

  it('does not audit an update that changes nothing', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue(target());
    prisma.user.findUniqueOrThrow.mockResolvedValue(row());

    const result = await service.update('user-1', 'admin-1', {
      role: 'USER',
    });

    expect(result.role).toBe('USER');
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.adminAudit.create).not.toHaveBeenCalled();
  });

  it('retries a serializable write conflict and keeps the update', async () => {
    const { service, prisma, $transaction } = makeService();
    prisma.user.findUnique.mockResolvedValue(target({ role: 'ADMIN' }));
    prisma.user.count.mockResolvedValue(1);
    prisma.user.update.mockResolvedValue(row({ role: 'USER' }));
    $transaction
      .mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('write conflict', {
          code: 'P2034',
          clientVersion: 'test',
        }),
      )
      .mockImplementationOnce(
        async (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma),
      );

    const result = await service.update('user-1', 'admin-1', { role: 'USER' });

    expect($transaction).toHaveBeenCalledTimes(2);
    expect(result.role).toBe('USER');
  });

  it('does not retry a genuine last-admin refusal', async () => {
    const { service, prisma, $transaction } = makeService();
    prisma.user.findUnique.mockResolvedValue(target({ role: 'ADMIN' }));
    prisma.user.count.mockResolvedValue(0);

    await expect(
      service.update('user-1', 'admin-1', { role: 'USER' }),
    ).rejects.toThrow('Keep at least one active admin.');

    expect($transaction).toHaveBeenCalledTimes(1);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
});

describe('AdminService.remove', () => {
  it('refuses to delete your own account', async () => {
    const { service, prisma } = makeService();

    await expect(
      service.remove('admin-1', 'admin-1', 'admin-login'),
    ).rejects.toThrow('You cannot delete your own account.');
    expect(prisma.user.delete).not.toHaveBeenCalled();
  });

  it('keeps the last active admin', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue(target({ role: 'ADMIN' }));
    prisma.user.count.mockResolvedValue(0);

    await expect(
      service.remove('user-1', 'admin-1', 'club-player'),
    ).rejects.toThrow('Keep at least one active admin.');
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('archives a player after the typed confirm and reports it', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue(target());
    prisma.user.update.mockResolvedValue(row());

    await expect(
      service.remove('user-1', 'admin-1', 'CLUB-PLAYER'),
    ).resolves.toEqual({ deleted: true });
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { deletedAt: expect.any(Date) },
    });
    expect(prisma.user.delete).not.toHaveBeenCalled();
    expect(prisma.adminAudit.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: 'admin-1',
        action: 'ARCHIVED',
        targetId: 'user-1',
      }),
    });
  });

  it('refuses a missing or wrong confirm before the write', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue(target());

    await expect(
      service.remove('user-1', 'admin-1', 'someone-else'),
    ).rejects.toThrow('Type the username to confirm.');

    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.adminAudit.create).not.toHaveBeenCalled();
  });

  it('restores an archived user and logs it', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique
      .mockResolvedValueOnce(target({ deletedAt: new Date() }))
      .mockResolvedValueOnce({ username: 'admin-login' });
    prisma.user.update.mockResolvedValue(row());

    const result = await service.restore('user-1', 'admin-1');

    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { deletedAt: null },
      select: expect.any(Object),
    });
    expect(prisma.adminAudit.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'RESTORED' }),
    });
    expect(result.id).toBe('user-1');
  });

  it('refuses to restore a user that is not archived', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue(target());

    await expect(service.restore('user-1', 'admin-1')).rejects.toThrow(
      'That account is not deleted.',
    );
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('refuses to edit an archived user', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue(
      target({ deletedAt: new Date() }),
    );

    await expect(
      service.update('user-1', 'admin-1', { role: 'ADMIN' }),
    ).rejects.toThrow('That account is deleted: restore it first.');
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('purges archives past the TTL', async () => {
    const { service, prisma } = makeService();
    prisma.user.deleteMany.mockResolvedValue({ count: 2 });
    const now = new Date('2026-12-05T10:00:00.000Z');

    await expect(service.purgeArchived(now)).resolves.toBe(2);

    expect(prisma.user.deleteMany).toHaveBeenCalledWith({
      where: { deletedAt: { lt: new Date('2026-11-05T10:00:00.000Z') } },
    });
  });

  it('answers 404 for an unknown user', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(
      service.remove('missing', 'admin-1', 'nobody'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('AdminService.stats', () => {
  it('counts each bucket and the recent signups in one transaction', async () => {
    const { service, prisma, $transaction } = makeService();
    prisma.user.count
      .mockResolvedValueOnce(12)
      .mockResolvedValueOnce(8)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(3)
      .mockResolvedValueOnce(7);

    const result = await service.stats(
      new Date('2026-12-05T10:00:00.000Z'),
    );

    expect(result).toEqual({
      total: 12,
      active: 8,
      disabled: 2,
      archived: 2,
      admins: 1,
      signupsLast7Days: 3,
      signupsLast30Days: 7,
    });
    expect($transaction).toHaveBeenCalledTimes(1);
    expect(prisma.user.count).toHaveBeenCalledWith({
      where: {
        createdAt: { gte: new Date('2026-11-28T10:00:00.000Z') },
      },
    });
  });
});

describe('AdminService.detail', () => {
  it('answers last login, accounts, status counts and audit rows', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue(detailRow());
    prisma.gameAnalysis.groupBy.mockResolvedValue([
      { status: 'COMPLETED', _count: { _all: 3 } },
      { status: 'RUNNING', _count: { _all: 1 } },
    ]);
    prisma.coachingGoal.groupBy.mockResolvedValue([
      { status: 'ACTIVE', _count: { _all: 2 } },
      { status: 'COMPLETED', _count: { _all: 1 } },
    ]);
    prisma.adminAudit.findMany.mockResolvedValue([
      auditRow({ action: 'DISABLED' }),
    ]);

    const result = await service.detail('user-1');

    expect(result).toMatchObject({
      id: 'user-1',
      email: 'club@example.com',
      lastLoginAt: '2026-12-05T09:00:00.000Z',
      games: 3,
      analyses: {
        total: 4,
        pending: 0,
        running: 1,
        completed: 3,
        failed: 0,
        cancelled: 0,
      },
      goals: { active: 2, completed: 1 },
    });
    expect(result.accounts).toEqual([
      {
        id: 'acc-1',
        platform: 'CHESS_COM',
        username: 'club-player',
        gameCount: 3,
      },
    ]);
    expect(result.audit).toHaveLength(1);
    expect(prisma.adminAudit.findMany).toHaveBeenCalledWith({
      where: { targetId: 'user-1' },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 20,
    });
  });

  it('answers 404 for an unknown user', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.gameAnalysis.groupBy.mockResolvedValue([]);
    prisma.coachingGoal.groupBy.mockResolvedValue([]);
    prisma.adminAudit.findMany.mockResolvedValue([]);

    await expect(service.detail('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

describe('AdminService.listAudit', () => {
  it('filters one actor and one target and pages by keyset', async () => {
    const { service, prisma } = makeService();
    prisma.adminAudit.findMany.mockResolvedValue([
      auditRow({ id: 'audit-1' }),
      auditRow({ id: 'audit-2' }),
    ]);

    const page = await service.listAudit({
      targetId: 'user-1',
      actorId: 'admin-1',
      take: 1,
    });

    const args = prisma.adminAudit.findMany.mock.calls[0][0] as {
      where: { AND: unknown[] };
      take: number;
    };
    expect(args.where.AND).toEqual([
      { targetId: 'user-1' },
      { actorId: 'admin-1' },
    ]);
    expect(args.take).toBe(2);
    expect(page.data).toHaveLength(1);
    expect(page.data[0]).toMatchObject({
      id: 'audit-1',
      actorUsername: 'admin-login',
      action: 'DISABLED',
      createdAt: '2026-12-05T10:00:00.000Z',
    });
    expect(page.nextCursor).not.toBeNull();
  });

  it('rejects a malformed audit cursor with a 400', async () => {
    const { service, prisma } = makeService();

    await expect(
      service.listAudit({ cursor: 'not-a-token' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.adminAudit.findMany).not.toHaveBeenCalled();
  });
});

describe('AdminService invites', () => {
  it('lists the newest 100 with both usernames', async () => {
    const { service, prisma } = makeService();
    prisma.invite.findMany.mockResolvedValue([
      {
        id: 'invite-1',
        code: 'K7M2QP4XZR9A',
        note: 'for Alex',
        usedAt: new Date('2026-12-05T10:00:00.000Z'),
        createdAt: new Date('2026-12-04T10:00:00.000Z'),
        createdBy: { username: 'admin' },
        usedBy: { username: 'alex' },
      },
    ]);

    const result = await service.listInvites();

    expect(result.data).toEqual([
      {
        id: 'invite-1',
        code: 'K7M2QP4XZR9A',
        note: 'for Alex',
        usedAt: '2026-12-05T10:00:00.000Z',
        createdAt: '2026-12-04T10:00:00.000Z',
        createdBy: 'admin',
        usedBy: 'alex',
      },
    ]);
  });

  it('creates an invite with a 12-character code and the note', async () => {
    const { service, prisma } = makeService();
    prisma.invite.create.mockImplementation((args: unknown) => {
      const input = args as { data: { code: string; note: string | null } };
      return Promise.resolve({
        id: 'invite-1',
        code: input.data.code,
        note: input.data.note,
        createdAt: new Date('2026-12-05T10:00:00.000Z'),
      });
    });

    const result = await service.createInvite('admin-1', '  for Alex ');

    expect(result.code).toMatch(/^[A-HJ-NP-Z2-9]{12}$/);
    expect(result.note).toBe('for Alex');
    expect(prisma.invite.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ createdById: 'admin-1' }),
      }),
    );
  });

  it('revokes an unused invite', async () => {
    const { service, prisma } = makeService();
    prisma.invite.findUnique.mockResolvedValue({ usedAt: null });

    await expect(service.revokeInvite('invite-1')).resolves.toEqual({
      deleted: true,
    });
  });

  it('refuses to revoke a used invite or an unknown id', async () => {
    const { service, prisma } = makeService();
    prisma.invite.findUnique.mockResolvedValue({ usedAt: new Date() });

    await expect(service.revokeInvite('invite-1')).rejects.toThrow(
      'That invite has already been used.',
    );
    prisma.invite.findUnique.mockResolvedValue(null);
    await expect(service.revokeInvite('nope')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
