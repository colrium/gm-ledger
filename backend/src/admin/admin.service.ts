import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  DEFAULT_ADMIN_PAGE_SIZE,
  MAX_ADMIN_PAGE_SIZE,
} from './dto/admin.dto';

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
}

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
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Cursor-paginated user list, newest first. `query` matches the username,
   * the email or the display name case-insensitively; `cursor` is the opaque
   * token from the previous `nextCursor`, keyset-paged by `(createdAt, id)`.
   */
  async list(filter: AdminListFilter = {}) {
    const take = this.pageSize(filter.take);
    const conditions: Prisma.UserWhereInput[] = [];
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

  /** Change a user's role, disable or re-enable them. */
  async update(
    id: string,
    adminId: string,
    input: { role?: UserRole; disabled?: boolean },
  ): Promise<AdminUserSummary> {
    if (input.role === undefined && input.disabled === undefined) {
      throw new BadRequestException('Send a role or a disabled flag to update.');
    }
    const target = await this.findTarget(id);

    if (id === adminId) {
      if (input.role !== undefined && input.role !== target.role) {
        throw new BadRequestException('You cannot change your own role.');
      }
      if (input.disabled === true) {
        throw new BadRequestException('You cannot disable your own account.');
      }
    }

    const losesAdmin =
      target.role === 'ADMIN' &&
      !target.disabled &&
      (input.role === 'USER' || input.disabled === true);
    if (losesAdmin) await this.assertAnotherAdmin(id);

    const row = await this.prisma.user.update({
      where: { id },
      data: {
        ...(input.role !== undefined ? { role: input.role } : {}),
        ...(input.disabled !== undefined ? { disabled: input.disabled } : {}),
      },
      select: ADMIN_USER_SELECT,
    });
    return this.summary(row);
  }

  /** Delete a user. Every owned row cascades, as with the account delete. */
  async remove(id: string, adminId: string) {
    if (id === adminId) {
      throw new BadRequestException('You cannot delete your own account.');
    }
    const target = await this.findTarget(id);
    if (target.role === 'ADMIN' && !target.disabled) {
      await this.assertAnotherAdmin(id);
    }
    await this.prisma.user.delete({ where: { id } });
    return { deleted: true };
  }

  private async findTarget(id: string) {
    const target = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true, disabled: true },
    });
    if (!target) throw new NotFoundException(`User ${id} not found`);
    return target;
  }

  /** Throw unless some other account is still an active admin. */
  private async assertAnotherAdmin(id: string) {
    const others = await this.prisma.user.count({
      where: { id: { not: id }, role: 'ADMIN', disabled: false },
    });
    if (others === 0) {
      throw new BadRequestException('Keep at least one active admin.');
    }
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
