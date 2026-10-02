import { Body, Controller, Delete, Post } from '@nestjs/common';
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

class PlatformTokenDto extends LinkAccountDto {
  @IsString()
  @MinLength(8)
  token!: string;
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

  /** Store a Lichess OAuth token for private-game imports. */
  @Post('token')
  setToken(@Body() dto: PlatformTokenDto) {
    return this.platformsService.setToken(
      dto.userId,
      dto.platform,
      dto.username,
      dto.token,
    );
  }

  @Delete('token')
  clearToken(@Body() dto: LinkAccountDto) {
    return this.platformsService.clearToken(
      dto.userId,
      dto.platform,
      dto.username,
    );
  }
}
