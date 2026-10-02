import { Body, Controller, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
} from 'class-validator';
import { PlatformsService } from './platforms.service';

class LinkAccountDto {
  @IsString()
  userId!: string;

  @IsIn(['CHESS_COM', 'LICHESS'])
  platform!: 'CHESS_COM' | 'LICHESS';

  @IsString()
  @MinLength(2)
  username!: string;
}

class SyncGamesDto {
  @IsIn(['CHESS_COM', 'LICHESS'])
  platform!: 'CHESS_COM' | 'LICHESS';

  @IsString()
  @MinLength(2)
  username!: string;

  @IsString()
  userId!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  max?: number;
}

@ApiTags('platforms')
@Controller('platforms')
export class PlatformsController {
  constructor(private readonly platformsService: PlatformsService) {}

  @Post('link')
  link(@Body() dto: LinkAccountDto) {
    return this.platformsService.linkAccount(
      dto.userId,
      dto.platform,
      dto.username,
    );
  }

  @Post('sync')
  async sync(@Body() dto: SyncGamesDto) {
    return this.platformsService.syncGames(
      dto.platform,
      dto.username,
      dto.userId,
      dto.max ?? 50,
    );
  }
}
