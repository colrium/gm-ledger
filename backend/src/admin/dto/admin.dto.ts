import { ApiProperty } from '@nestjs/swagger';
import { AdminAction, UserRole } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const DEFAULT_ADMIN_PAGE_SIZE = 25;
export const MAX_ADMIN_PAGE_SIZE = 100;
/** Longest disable reason the API stores and repeats on login. */
export const MAX_DISABLE_REASON = 200;

/**
 * Cursor-based user listing. `query` matches the username, the email or the
 * display name (case-insensitive substring); `cursor` is the opaque token from
 * the previous response's `nextCursor`.
 */
export class ListAdminUsersDto {
  @ApiProperty({
    required: false,
    maxLength: 100,
    description: 'Case-insensitive substring of username, email or name',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  query?: string;

  @ApiProperty({
    required: false,
    description: 'Opaque page token from the previous `nextCursor`',
  })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  cursor?: string;

  @ApiProperty({
    required: false,
    enum: ['active', 'disabled', 'archived', 'all'],
    default: 'active-and-disabled',
    description:
      'Status filter; omitting it lists active and disabled (archived ' +
      'hidden), `all` includes archived rows.',
  })
  @IsOptional()
  @IsIn(['active', 'disabled', 'archived', 'all'])
  status?: 'active' | 'disabled' | 'archived' | 'all';

  @ApiProperty({ required: false, enum: UserRole })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @ApiProperty({
    required: false,
    minimum: 1,
    maximum: MAX_ADMIN_PAGE_SIZE,
    default: DEFAULT_ADMIN_PAGE_SIZE,
    description: 'Rows per page; defaults to 25 and is capped at 100.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_ADMIN_PAGE_SIZE)
  take?: number;
}

/** Counts for the admin overview, in one read-only transaction. */
export class AdminStatsDto {
  @ApiProperty() total!: number;
  @ApiProperty() active!: number;
  @ApiProperty() disabled!: number;
  @ApiProperty() archived!: number;
  @ApiProperty({ description: 'Active (not disabled or archived) admins' })
  admins!: number;
  @ApiProperty() signupsLast7Days!: number;
  @ApiProperty() signupsLast30Days!: number;
}

/** One linked account row in the user detail. */
export class AdminAccountDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['CHESS_COM', 'LICHESS'] })
  platform!: string;
  @ApiProperty() username!: string;
  @ApiProperty() gameCount!: number;
}

/** One user, with the facts an admin needs before acting. */
export class AdminUserDetailDto {
  @ApiProperty() id!: string;
  @ApiProperty({ nullable: true, type: String })
  username!: string | null;
  @ApiProperty({ nullable: true, type: String })
  email!: string | null;
  @ApiProperty({ nullable: true, type: String })
  name!: string | null;
  @ApiProperty({ enum: UserRole })
  role!: UserRole;
  @ApiProperty() disabled!: boolean;
  @ApiProperty({ nullable: true, type: String })
  disabledReason!: string | null;
  @ApiProperty({ nullable: true, format: 'date-time', type: String })
  disabledAt!: string | null;
  @ApiProperty({ nullable: true, format: 'date-time', type: String })
  deletedAt!: string | null;
  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
  @ApiProperty({ nullable: true, format: 'date-time', type: String })
  lastLoginAt!: string | null;
  @ApiProperty({ type: [AdminAccountDto] })
  accounts!: AdminAccountDto[];
  @ApiProperty({ description: 'Games across every linked account' })
  games!: number;
  @ApiProperty({ type: Object, description: 'Counts per analysis status' })
  analyses!: Record<string, number>;
  @ApiProperty({
    type: Object,
    description: 'Goals with status ACTIVE and COMPLETED',
  })
  goals!: { active: number; completed: number };
  @ApiProperty({ type: () => [AdminAuditDto], description: 'Latest 20 rows' })
  audit!: AdminAuditDto[];
}

/** One row of the admin table, as the API returns it. */
export class AdminUserDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ nullable: true, type: String })
  username!: string | null;

  @ApiProperty({ nullable: true, type: String })
  email!: string | null;

  @ApiProperty({ nullable: true, type: String })
  name!: string | null;

  @ApiProperty({ enum: UserRole })
  role!: UserRole;

  @ApiProperty()
  disabled!: boolean;

  @ApiProperty()
  gameCount!: number;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

/** One page of users plus the token for the next one. */
export class AdminUsersPageDto {
  @ApiProperty({ type: [AdminUserDto] })
  data!: AdminUserDto[];

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Opaque token for the next page; null on the last one',
  })
  nextCursor!: string | null;
}

/** Filters for the audit stream: one actor, one target, or both. */
export class ListAdminAuditDto {
  @ApiProperty({ required: false, maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  targetId?: string;

  @ApiProperty({ required: false, maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  actorId?: string;

  @ApiProperty({
    required: false,
    description: 'Opaque page token from the previous `nextCursor`',
  })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  cursor?: string;

  @ApiProperty({
    required: false,
    minimum: 1,
    maximum: MAX_ADMIN_PAGE_SIZE,
    default: DEFAULT_ADMIN_PAGE_SIZE,
    description: 'Rows per page; defaults to 25 and is capped at 100.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_ADMIN_PAGE_SIZE)
  take?: number;
}

/** One admin mutation as the audit stream returns it. */
export class AdminAuditDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  actorId!: string;

  @ApiProperty({ nullable: true, type: String })
  actorUsername!: string | null;

  @ApiProperty({ enum: AdminAction })
  action!: AdminAction;

  @ApiProperty()
  targetId!: string;

  @ApiProperty({ nullable: true, type: String })
  targetUsername!: string | null;

  @ApiProperty({
    type: Object,
    nullable: true,
    description: 'Before/after state of the change, plus the disable reason',
  })
  details!: Record<string, unknown> | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

/** One page of the audit stream plus the token for the next one. */
export class AdminAuditPageDto {
  @ApiProperty({ type: [AdminAuditDto] })
  data!: AdminAuditDto[];

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Opaque token for the next page; null on the last one',
  })
  nextCursor!: string | null;
}

/** A partial update: send a role, a disabled flag, or both. */

export class UpdateAdminUserDto {
  @ApiProperty({ enum: UserRole, required: false })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @ApiProperty({
    required: false,
    description: 'False re-enables the account; a disabled account cannot sign in.',
  })
  @IsOptional()
  @IsBoolean()
  disabled?: boolean;

  @ApiProperty({
    required: false,
    maxLength: MAX_DISABLE_REASON,
    description:
      'Why the account is disabled; stored with the disable, repeated on ' +
      'login and cleared on re-enable. Only valid with `disabled: true`.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_DISABLE_REASON)
  reason?: string;
}

/** An optional note so an admin can remember who an invite is for. */
export class CreateInviteDto {
  @ApiProperty({ required: false, maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

/** One invite row: its code is shown to the admin so it can be shared. */
export class AdminInviteDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ description: 'Shared with the new player' })
  code!: string;

  @ApiProperty({ nullable: true, type: String })
  note!: string | null;

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  usedAt!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ nullable: true, type: String })
  createdBy!: string | null;

  @ApiProperty({ nullable: true, type: String })
  usedBy!: string | null;
}

/** The newest 100 invites, used and unused. */
export class AdminInvitesDto {
  @ApiProperty({ type: [AdminInviteDto] })
  data!: AdminInviteDto[];
}
