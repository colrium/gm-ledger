import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
} from 'class-validator';
import { GameResult, GameSource, Platform, TimeClass } from '@prisma/client';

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
 * Cursor-based game listing. `cursor` is an opaque
 * `<playedAt ISO>_<id>` token returned as `nextCursor`; filters narrow the
 * window. Ordered by `playedAt` desc, `id` desc.
 */
export class ListGamesQueryDto {
  @ApiProperty({ description: 'PlatformAccount id scoping the list' })
  @IsString()
  accountId!: string;

  @ApiProperty({ required: false, minimum: 1, maximum: 200, default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  take?: number;

  @ApiProperty({
    required: false,
    description: 'Opaque page token from the previous `nextCursor`',
  })
  @IsOptional()
  @IsString()
  cursor?: string;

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
  opening?: string;

  @ApiProperty({ required: false, format: 'date-time' })
  @IsOptional()
  @IsISO8601()
  since?: string;

  @ApiProperty({ required: false, format: 'date-time' })
  @IsOptional()
  @IsISO8601()
  until?: string;

  @ApiProperty({ required: false, description: 'Legacy offset fallback (prefer `cursor`)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skip?: number;
}
