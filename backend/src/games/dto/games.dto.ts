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
import { GameSource, Platform, TimeClass } from '@prisma/client';

export class CreateGameDto {
  @IsString()
  accountId!: string;

  @IsEnum(Platform)
  platform!: Platform;

  @IsString()
  @MinLength(1)
  externalId!: string;

  @IsString()
  @MinLength(1)
  pgn!: string;

  @IsOptional()
  @IsEnum(GameSource)
  source?: GameSource;

  @IsOptional()
  @IsString()
  timeControl?: string;

  @IsOptional()
  @IsEnum(TimeClass)
  timeClass?: TimeClass;

  @IsOptional()
  @IsBoolean()
  rated?: boolean;

  @IsOptional()
  @IsString()
  whiteUsername?: string;

  @IsOptional()
  @IsString()
  blackUsername?: string;

  @IsOptional()
  @IsString()
  openingName?: string;

  @IsOptional()
  @IsISO8601()
  playedAt?: string;

  @IsOptional()
  @IsString()
  endReason?: string;
}

export class ListGamesQueryDto {
  @IsString()
  accountId!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  take?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skip?: number;
}
