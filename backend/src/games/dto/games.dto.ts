import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { GameResult, GameSource, Platform, TimeClass } from '@prisma/client';

/** Page size used when the caller omits `take`. */
export const DEFAULT_GAMES_PAGE_SIZE = 20;
/** Largest page a caller may request explicitly. */
export const MAX_GAMES_PAGE_SIZE = 100;

/** The only server-side sort key. `id` is the stable tie-breaker. */
export const GAME_SORT_KEYS = ['playedAt'] as const;
export type GameSortKey = (typeof GAME_SORT_KEYS)[number];
export type SortDirection = 'asc' | 'desc';

export class CreateGameDto {
  @ApiProperty({ example: 'cuid-account-id' })
  @IsString()
  accountId!: string;

  @ApiProperty({ enum: Platform, example: 'CHESS_COM' })
  @IsEnum(Platform)
  platform!: Platform;

  @ApiProperty({ example: 'https://www.chess.com/game/live/123' })
  @IsString()
  @MinLength(1)
  externalId!: string;

  @ApiProperty({ description: 'Full game PGN (validated with chess.js)' })
  @IsString()
  @MinLength(1)
  pgn!: string;

  @ApiProperty({ enum: GameSource, required: false, default: 'IMPORTED' })
  @IsOptional()
  @IsEnum(GameSource)
  source?: GameSource;

  @ApiProperty({ required: false, example: '600+5' })
  @IsOptional()
  @IsString()
  timeControl?: string;

  @ApiProperty({ enum: TimeClass, required: false, example: 'RAPID' })
  @IsOptional()
  @IsEnum(TimeClass)
  timeClass?: TimeClass;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  rated?: boolean;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  whiteUsername?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  blackUsername?: string;

  @ApiProperty({ required: false, example: 'Italian Game' })
  @IsOptional()
  @IsString()
  openingName?: string;

  @ApiProperty({ required: false, format: 'date-time' })
  @IsOptional()
  @IsISO8601()
  playedAt?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  endReason?: string;
}

/**
 * Cursor-based game listing.
 *
 * Without `accountId` the stream is every game owned by the caller, across
 * all linked accounts. With `accountId` it is that account only, and the
 * controller still checks that the account belongs to the caller.
 *
 * `cursor` is an opaque token from the previous response's `nextCursor`; it
 * is bound to the sort key and direction, so changing either needs a fresh
 * first page. Ordered by `(playedAt, id)` with missing dates last.
 */
export class ListGamesQueryDto {
  @ApiProperty({
    required: false,
    description:
      'Restrict to one linked account (must belong to the caller). Omit to page the whole library.',
  })
  @IsOptional()
  @IsString()
  accountId?: string;

  @ApiProperty({
    required: false,
    minimum: 1,
    maximum: MAX_GAMES_PAGE_SIZE,
    default: DEFAULT_GAMES_PAGE_SIZE,
    description: 'Rows per page; defaults to 20 and is capped at 100.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_GAMES_PAGE_SIZE)
  take?: number;

  @ApiProperty({
    required: false,
    description: 'Opaque page token from the previous `nextCursor`',
  })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  cursor?: string;

  @ApiProperty({ enum: Platform, required: false })
  @IsOptional()
  @IsEnum(Platform)
  platform?: Platform;

  @ApiProperty({ enum: TimeClass, required: false })
  @IsOptional()
  @IsEnum(TimeClass)
  timeClass?: TimeClass;

  @ApiProperty({ enum: GameResult, required: false })
  @IsOptional()
  @IsEnum(GameResult)
  result?: GameResult;

  @ApiProperty({ required: false, description: 'Substring match on opening name' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  opening?: string;

  @ApiProperty({ required: false, format: 'date-time' })
  @IsOptional()
  @IsISO8601()
  since?: string;

  @ApiProperty({ required: false, format: 'date-time' })
  @IsOptional()
  @IsISO8601()
  until?: string;

  @ApiProperty({
    enum: GAME_SORT_KEYS,
    required: false,
    default: 'playedAt',
    description: 'The only server-side sort key.',
  })
  @IsOptional()
  @IsIn(GAME_SORT_KEYS)
  sort?: GameSortKey;

  @ApiProperty({
    enum: ['asc', 'desc'],
    required: false,
    default: 'desc',
  })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  dir?: SortDirection;
}
