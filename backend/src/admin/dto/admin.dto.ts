import { ApiProperty } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const DEFAULT_ADMIN_PAGE_SIZE = 25;
export const MAX_ADMIN_PAGE_SIZE = 100;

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
}
