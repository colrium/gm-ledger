import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AdminAction, Platform, Prisma, UserRole } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import {
  DEFAULT_ADMIN_PAGE_SIZE,
  MAX_ADMIN_PAGE_SIZE,
} from './dto/admin.dto';

const INVITE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** A 12-character code, with the characters that read alike left out. */
function createInviteCode(): string {
  const bytes = randomBytes(12);
  let code = '';
  for (const byte of bytes) code += INVITE_ALPHABET[byte % INVITE_ALPHABET.length];
  return code;
}

/** The columns one admin table row needs; every read selects this. */
const ADMIN_USER_SELECT = {
  id: true,
  username: true,
  email: true,
  name: true,
  role: true,
  disabled: true,
  createdAt: true,
  accounts: { select: { _count: { select: { games: true } } } },
} as const;

type AdminUserRow = Prisma.UserGetPayload<{ select: typeof ADMIN_USER_SELECT }>;

/** The user detail select: profile, counts and the linked accounts. */
const ADMIN_DETAIL_SELECT = {
  id: true,
  username: true,
  email: true,
  name: true,
  role: true,
  disabled: true,
  disabledReason: true,
  disabledAt: true,
  deletedAt: true,
  createdAt: true,
  lastLoginAt: true,
  accounts: {
    select: {
      id: true,
      platform: true,
      username: true,
      _count: { select: { games: true } },
    },
    orderBy: { createdAt: 'asc' },
  },
} as const;

/** One user as the admin table renders it. */
export interface AdminUserSummary {
  id: string;
  username: string | null;
  email: string | null;
  name: string | null;
  role: UserRole;
  disabled: boolean;
  createdAt: string;
  gameCount: number;
}

export interface AdminListFilter {
  query?: string;
  cursor?: string;
  take?: number;
  role?: UserRole;
  status?: 'active' | 'disabled' | 'archived' | 'all';
}

export interface AdminStats {
  total: number;
  active: number;
  disabled: number;
  archived: number;
  admins: number;
  signupsLast7Days: number;
  signupsLast30Days: number;
}

export interface AdminUserDetail {
  id: string;
  username: string | null;
  email: string | null;
  name: string | null;
  role: UserRole;
  disabled: boolean;
  disabledReason: string | null;
  disabledAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  accounts: {
    id: string;
    platform: Platform;
    username: string;
    gameCount: number;
  }[];
  games: number;
  analyses: {
    total: number;
    pending: number;
    running: number;
    completed: number;
    failed: number;
    cancelled: number;
  };
  goals: { active: number; completed: number };
  audit: AdminAuditEntry[];
}

export interface AdminAuditFilter {
  targetId?: string;
  actorId?: string;
  cursor?: string;
  take?: number;
}

/** One logged admin mutation, as the audit stream returns it. */
export interface AdminAuditEntry {
  id: string;
  actorId: string;
  actorUsername: string | null;
  action: AdminAction;
  targetId: string;
  targetUsername: string | null;
  details: Prisma.JsonValue | null;
  createdAt: string;
}

type AdminAuditRow = {
  id: string;
  actorId: string;
  actorUsername: string | null;
  action: AdminAction;
  targetId: string;
  targetUsername: string | null;
  details: Prisma.JsonValue | null;
  createdAt: Date;
};

/**
 * User administration. Every route is behind `AdminGuard`; the rules here
 * are the invariants an admin cannot break: they cannot edit themselves, and
 * the last active admin can be neither demoted, disabled nor deleted.
 *
 * `disabled` is a flag, not a delete: the password, games, recovery codes
 * and relationships stay, while login and the guard refuse the account.
 */
@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Cursor-paginated user list, newest first. `query` matches the username,
   * the email or the display name case-insensitively; `cursor` is the opaque
   * token from the previous `nextCursor`, keyset-paged by `(createdAt, id)`.
   */
  async list(filter: AdminListFilter = {}) {
    const take = this.pageSize(filter.take);
    // An archived delete is hidden by default; `all` includes it.
    const conditions: Prisma.UserWhereInput[] = [
      this.statusFilter(filter.status),
    ];
    if (filter.role) conditions.push({ role: filter.role });
    const query = filter.query?.trim();
    if (query) {
      conditions.push({
        OR: [
          { username: { contains: query, mode: 'insensitive' } },
          { email: { contains: query, mode: 'insensitive' } },
          { name: { contains: query, mode: 'insensitive' } },
        ],
      });
    }
    const cursor = this.decodeCursor(filter.cursor);
    if (cursor) {
      const createdAt = new Date(cursor.createdAt);
      conditions.push({
        OR: [
          { createdAt: { lt: createdAt } },
          { createdAt, id: { lt: cursor.id } },
        ],
      });
    }

    const rows = await this.prisma.user.findMany({
      where: conditions.length ? { AND: conditions } : {},
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      select: ADMIN_USER_SELECT,
    });

    const hasMore = rows.length > take;
    const page = hasMore ? rows.slice(0, take) : rows;
    const data = page.map((row) => this.summary(row));
    const last = page[page.length - 1];
    return {
      data,
      nextCursor:
        hasMore && last
          ? this.encodeCursor({
              createdAt: last.createdAt.toISOString(),
              id: last.id,
            })
          : null,
    };
  }

  /** Counts for the admin overview, in one read-only transaction. */
  async stats(now = new Date()): Promise<AdminStats> {
    const last7 = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const last30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const [
      total,
      active,
      disabled,
      archived,
      admins,
      signupsLast7Days,
      signupsLast30Days,
    ] = await this.prisma.$transaction([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { deletedAt: null, disabled: false } }),
      this.prisma.user.count({ where: { deletedAt: null, disabled: true } }),
      this.prisma.user.count({ where: { deletedAt: { not: null } } }),
      this.prisma.user.count({
        where: { deletedAt: null, disabled: false, role: 'ADMIN' },
      }),
      this.prisma.user.count({ where: { createdAt: { gte: last7 } } }),
      this.prisma.user.count({ where: { createdAt: { gte: last30 } } }),
    ]);
    return {
      total,
      active,
      disabled,
      archived,
      admins,
      signupsLast7Days,
      signupsLast30Days,
    };
  }

  /**
   * One user with the facts an admin needs before acting: profile, last
   * login, linked accounts and games, analyses by status, goals and the
   * latest audit rows.
   */
  async detail(id: string): Promise<AdminUserDetail> {
    const [user, analysisGroups, goalGroups, audit] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id },
        select: ADMIN_DETAIL_SELECT,
      }),
      this.prisma.gameAnalysis.groupBy({
        by: ['status'],
        where: { userId: id },
        _count: { _all: true },
      }),
      this.prisma.coachingGoal.groupBy({
        by: ['status'],
        where: { userId: id },
        _count: { _all: true },
      }),
      this.prisma.adminAudit.findMany({
        where: { targetId: id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 20,
      }),
    ]);
    if (!user) throw new NotFoundException(`User ${id} not found`);

    const statusCount = (status: string) =>
      analysisGroups.find((row) => row.status === status)?._count._all ?? 0;
    const goalCount = (status: string) =>
      goalGroups.find((row) => row.status === status)?._count._all ?? 0;
    const analyses = {
      total: analysisGroups.reduce((sum, row) => sum + row._count._all, 0),
      pending: statusCount('PENDING'),
      running: statusCount('RUNNING'),
      completed: statusCount('COMPLETED'),
      failed: statusCount('FAILED'),
      cancelled: statusCount('CANCELLED'),
    };
    const accounts = user.accounts.map((account) => ({
      id: account.id,
      platform: account.platform,
      username: account.username,
      gameCount: account._count.games,
    }));
    return {
      id: user.id,
      username: user.username,
      email: user.email,
      name: user.name,
      role: user.role,
      disabled: user.disabled,
      disabledReason: user.disabledReason,
      disabledAt: user.disabledAt?.toISOString() ?? null,
      deletedAt: user.deletedAt?.toISOString() ?? null,
      createdAt: user.createdAt.toISOString(),
      lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
      accounts,
      games: accounts.reduce((sum, account) => sum + account.gameCount, 0),
      analyses,
      goals: {
        active: goalCount('ACTIVE'),
        completed: goalCount('COMPLETED'),
      },
      audit: audit.map((row) => this.auditEntry(row)),
    };
  }

  /** The status where-clause; the default hides archived users. */
  private statusFilter(
    status?: 'active' | 'disabled' | 'archived' | 'all',
  ): Prisma.UserWhereInput {
    switch (status) {
      case 'all':
        return {};
      case 'archived':
        return { deletedAt: { not: null } };
      case 'disabled':
        return { deletedAt: null, disabled: true };
      case 'active':
        return { deletedAt: null, disabled: false };
      default:
        return { deletedAt: null };
    }
  }

  /** Change a user's role, disable or re-enable them. */
  async update(
    id: string,
    adminId: string,
    input: { role?: UserRole; disabled?: boolean; reason?: string },
  ): Promise<AdminUserSummary> {
    if (input.role === undefined && input.disabled === undefined) {
      throw new BadRequestException('Send a role or a disabled flag to update.');
    }
    const reason = input.reason?.trim() || null;
    if (reason && input.disabled !== true) {
      throw new BadRequestException(
        'Send a reason only when disabling an account.',
      );
    }
    // The target read, the invariant, the write and its audit row are one
    // serializable transaction behind one admin lock: two admins demoting
    // each other cannot both pass the count.
    return this.withAdminRetry(() =>
      this.prisma.$transaction(
        async (tx) => {
          await this.lockAdminMutations(tx);
          const target = await this.findTarget(id, tx);
          if (target.deletedAt) {
            throw new BadRequestException(
              'That account is deleted: restore it first.',
            );
          }

          if (id === adminId) {
            if (input.role !== undefined && input.role !== target.role) {
              throw new BadRequestException('You cannot change your own role.');
            }
            if (input.disabled === true) {
              throw new BadRequestException(
                'You cannot disable your own account.',
              );
            }
          }

          const roleChanged =
            input.role !== undefined && input.role !== target.role;
          const disabledChanged =
            input.disabled !== undefined && input.disabled !== target.disabled;
          const nextRole = input.role ?? target.role;
          const nextDisabled = input.disabled ?? target.disabled;

          // A request that changes nothing is not a mutation: no write and
          // no audit row, just the row the client already sees.
          if (!roleChanged && !disabledChanged) {
            const unchanged = await tx.user.findUniqueOrThrow({
              where: { id },
              select: ADMIN_USER_SELECT,
            });
            return this.summary(unchanged);
          }

          // Check the state after the write, not before it: a concurrent
          // admin may already have demoted this target, and a stale demotion
          // would otherwise pass as a no-op and leave no active admin.
          const staysActiveAdmin = nextRole === 'ADMIN' && !nextDisabled;
          if (!staysActiveAdmin) await this.assertAnotherAdmin(id, tx);

          const row = await tx.user.update({
            where: { id },
            data: {
              ...(roleChanged ? { role: nextRole } : {}),
              ...(disabledChanged
                ? {
                    disabled: nextDisabled,
                    disabledReason: nextDisabled ? reason : null,
                    disabledAt: nextDisabled ? new Date() : null,
                  }
                : {}),
            },
            select: ADMIN_USER_SELECT,
          });
          await this.writeAudit(tx, {
            actorId: adminId,
            action: disabledChanged
              ? nextDisabled
                ? AdminAction.DISABLED
                : AdminAction.ENABLED
              : AdminAction.ROLE_CHANGED,
            target,
            details: {
              from: { role: target.role, disabled: target.disabled },
              to: {
                role: nextRole,
                disabled: nextDisabled,
                ...(nextDisabled && reason ? { reason } : {}),
              },
            },
          });
          return this.summary(row);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      ),
    );
  }

  /**
   * Delete a user: archive them, keeping the row and its data. The caller
   * must type the username or email, so a stale page cannot delete someone
   * else; restore clears the mark, and a nightly purge drops old archives.
   */
  async remove(id: string, adminId: string, confirm: string) {
    return this.withAdminRetry(() =>
      this.prisma.$transaction(
        async (tx) => {
          await this.lockAdminMutations(tx);
          if (id === adminId) {
            throw new BadRequestException('You cannot delete your own account.');
          }
          const target = await this.findTarget(id, tx);
          if (target.deletedAt) {
            throw new BadRequestException('That account is already deleted.');
          }
          if (!this.confirms(target, confirm)) {
            throw new BadRequestException('Type the username to confirm.');
          }
          if (target.role === 'ADMIN' && !target.disabled) {
            await this.assertAnotherAdmin(id, tx);
          }
          await tx.user.update({
            where: { id },
            data: { deletedAt: new Date() },
          });
          await this.writeAudit(tx, {
            actorId: adminId,
            action: AdminAction.ARCHIVED,
            target,
            details: {
              from: { role: target.role, disabled: target.disabled },
            },
          });
          return { deleted: true };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      ),
    );
  }

  /** Undo an archived delete inside the TTL window. */
  async restore(id: string, adminId: string): Promise<AdminUserSummary> {
    return this.withAdminRetry(() =>
      this.prisma.$transaction(
        async (tx) => {
          await this.lockAdminMutations(tx);
          const target = await this.findTarget(id, tx);
          if (!target.deletedAt) {
            throw new BadRequestException('That account is not deleted.');
          }
          const row = await tx.user.update({
            where: { id },
            data: { deletedAt: null },
            select: ADMIN_USER_SELECT,
          });
          await this.writeAudit(tx, {
            actorId: adminId,
            action: AdminAction.RESTORED,
            target,
            details: {
              from: { role: target.role, disabled: target.disabled },
            },
          });
          return this.summary(row);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      ),
    );
  }

  /**
   * Nightly: hard-delete archives past `DELETED_USER_TTL_DAYS` (30 by
   * default). The same cutoff is available on demand through
   * `npm run users:purge`.
   */
  @Cron(CronExpression.EVERY_DAY_AT_5AM)
  async purgeArchived(now = new Date()): Promise<number> {
    const parsed = Number.parseInt(
      process.env.DELETED_USER_TTL_DAYS ?? '30',
      10,
    );
    const days = Number.isFinite(parsed) && parsed > 0 ? parsed : 30;
    const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    const result = await this.prisma.user.deleteMany({
      where: { deletedAt: { lt: cutoff } },
    });
    this.logger.log(`Purged ${result.count} archived users`);
    return result.count;
  }

  /** The newest 100 invites, used and unused, with both usernames. */
  async listInvites() {
    const rows = await this.prisma.invite.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 100,
      select: {
        id: true,
        code: true,
        note: true,
        usedAt: true,
        createdAt: true,
        createdBy: { select: { username: true } },
        usedBy: { select: { username: true } },
      },
    });
    return {
      data: rows.map((row) => ({
        id: row.id,
        code: row.code,
        note: row.note,
        usedAt: row.usedAt?.toISOString() ?? null,
        createdAt: row.createdAt.toISOString(),
        createdBy: row.createdBy?.username ?? null,
        usedBy: row.usedBy?.username ?? null,
      })),
    };
  }

  /**
   * A fresh unused code. A code is 12 characters from 31, so a collision
   * is vanishingly unlikely; the unique index retries a P2002 twice anyway.
   */
  async createInvite(actorId: string, note?: string) {
    for (let attempt = 1; ; attempt += 1) {
      try {
        const row = await this.prisma.invite.create({
          data: {
            code: createInviteCode(),
            note: note?.trim() || null,
            createdById: actorId,
          },
          select: { id: true, code: true, note: true, createdAt: true },
        });
        return {
          id: row.id,
          code: row.code,
          note: row.note,
          usedAt: null,
          createdAt: row.createdAt.toISOString(),
          createdBy: null,
          usedBy: null,
        };
      } catch (err) {
        const collision =
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002';
        if (attempt >= 3 || !collision) throw err;
      }
    }
  }

  /** Revoke an unused invite; a used one is kept as the account's origin. */
  async revokeInvite(id: string) {
    const row = await this.prisma.invite.findUnique({
      where: { id },
      select: { usedAt: true },
    });
    if (!row) throw new NotFoundException(`Invite ${id} not found`);
    if (row.usedAt) {
      throw new BadRequestException('That invite has already been used.');
    }
    const removed = await this.prisma.invite.deleteMany({
      where: { id, usedAt: null },
    });
    if (removed.count !== 1) {
      throw new BadRequestException('That invite has already been used.');
    }
    return { deleted: true };
  }

  /** The typed handle must match the target username or email. */
  private confirms(
    target: { username: string | null; email: string | null },
    confirm: string | undefined,
  ): boolean {
    const value = confirm?.trim().toLowerCase();
    if (!value) return false;
    return (
      target.username?.toLowerCase() === value ||
      target.email?.toLowerCase() === value
    );
  }

  /**
   * Serializable isolation alone does not abort this write skew: two
   * `COUNT`-then-`UPDATE` transactions both committed in a probe and left
   * no admin. One transaction-scoped advisory lock serializes the rare
   * admin mutations instead; reads are unaffected.
   */
  private async lockAdminMutations(client: Prisma.TransactionClient) {
    // `executeRaw`, not `queryRaw`: the lock function returns `void`, which
    // Prisma cannot deserialize as a column.
    await client.$executeRawUnsafe(
      "SELECT pg_advisory_xact_lock(hashtext('gml.admin.invariants'))",
    );
  }

  /**
   * The audit stream: newest first, keyset paged by `(createdAt, id)`; one
   * actor and/or one target narrows it, and history outlives both rows.
   */
  async listAudit(filter: AdminAuditFilter = {}) {
    const take = this.pageSize(filter.take);
    const conditions: Prisma.AdminAuditWhereInput[] = [];
    if (filter.targetId) conditions.push({ targetId: filter.targetId });
    if (filter.actorId) conditions.push({ actorId: filter.actorId });
    const cursor = this.decodeCursor(filter.cursor);
    if (cursor) {
      const createdAt = new Date(cursor.createdAt);
      conditions.push({
        OR: [
          { createdAt: { lt: createdAt } },
          { createdAt, id: { lt: cursor.id } },
        ],
      });
    }

    const rows = await this.prisma.adminAudit.findMany({
      where: conditions.length ? { AND: conditions } : {},
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
    });
    const hasMore = rows.length > take;
    const page = hasMore ? rows.slice(0, take) : rows;
    const last = page[page.length - 1];
    return {
      data: page.map((row) => this.auditEntry(row)),
      nextCursor:
        hasMore && last
          ? this.encodeCursor({
              createdAt: last.createdAt.toISOString(),
              id: last.id,
            })
          : null,
    };
  }

  /** One audit row, written in the same transaction as its mutation. */
  private async writeAudit(
    tx: Prisma.TransactionClient,
    input: {
      actorId: string;
      action: AdminAction;
      target: { id: string; username: string | null };
      details: Prisma.InputJsonObject;
    },
  ) {
    const actor = await tx.user.findUnique({
      where: { id: input.actorId },
      select: { username: true },
    });
    await tx.adminAudit.create({
      data: {
        actorId: input.actorId,
        actorUsername: actor?.username ?? null,
        action: input.action,
        targetId: input.target.id,
        targetUsername: input.target.username,
        details: input.details,
      },
    });
  }

  private auditEntry(row: AdminAuditRow): AdminAuditEntry {
    return {
      id: row.id,
      actorId: row.actorId,
      actorUsername: row.actorUsername,
      action: row.action,
      targetId: row.targetId,
      targetUsername: row.targetUsername,
      details: row.details,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private async findTarget(id: string, client: Prisma.TransactionClient) {
    const target = await client.user.findUnique({
      where: { id },
      select: {
        id: true,
        username: true,
        email: true,
        role: true,
        disabled: true,
        deletedAt: true,
      },
    });
    if (!target) throw new NotFoundException(`User ${id} not found`);
    return target;
  }

  /** Throw unless some other account is still an active admin. */
  private async assertAnotherAdmin(
    id: string,
    client: Prisma.TransactionClient,
  ) {
    const others = await client.user.count({
      where: {
        id: { not: id },
        role: 'ADMIN',
        disabled: false,
        deletedAt: null,
      },
    });
    if (others === 0) {
      throw new BadRequestException('Keep at least one active admin.');
    }
  }

  /**
   * A serializable transaction can be aborted with P2034 when a concurrent
   * admin commits first. Retry only that code, three attempts with a short
   * jitter: a real invariant failure surfaces as a 400 and is never retried.
   */
  private async withAdminRetry<T>(fn: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await fn();
      } catch (err) {
        if (attempt >= 3 || !this.isRetryable(err)) throw err;
        await new Promise((resolve) =>
          setTimeout(resolve, 20 + Math.random() * 80),
        );
      }
    }
  }

  private isRetryable(err: unknown): boolean {
    return (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2034'
    );
  }

  private summary(row: AdminUserRow): AdminUserSummary {
    return {
      id: row.id,
      username: row.username,
      email: row.email,
      name: row.name,
      role: row.role,
      disabled: row.disabled,
      createdAt: row.createdAt.toISOString(),
      gameCount: row.accounts.reduce(
        (total, account) => total + account._count.games,
        0,
      ),
    };
  }

  private pageSize(requested?: number): number {
    if (requested === undefined) return DEFAULT_ADMIN_PAGE_SIZE;
    return Math.min(Math.max(Math.trunc(requested), 1), MAX_ADMIN_PAGE_SIZE);
  }

  private encodeCursor(cursor: { createdAt: string; id: string }): string {
    return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
  }

  private decodeCursor(raw?: string): { createdAt: string; id: string } | null {
    if (!raw) return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    } catch {
      throw new BadRequestException('cursor is not a valid page token');
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new BadRequestException('cursor is not a valid page token');
    }
    const token = parsed as Record<string, unknown>;
    const id = token.id;
    const createdAt = token.createdAt;
    if (
      typeof id !== 'string' ||
      id.length === 0 ||
      typeof createdAt !== 'string' ||
      Number.isNaN(new Date(createdAt).getTime())
    ) {
      throw new BadRequestException('cursor is not a valid page token');
    }
    return { id, createdAt };
  }
}
