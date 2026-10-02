import { Body, Controller, Delete, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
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
import { assertSelf, type AuthenticatedRequest } from '../auth/auth.guard';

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
  link(@Body() dto: LinkAccountDto, @Req() req: AuthenticatedRequest) {
    assertSelf(dto.userId, req);
    return this.platformsService.linkAccount(
      dto.userId,
      dto.platform,
      dto.username,
    );
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('sync')
  async sync(@Body() dto: SyncGamesDto, @Req() req: AuthenticatedRequest) {
    assertSelf(dto.userId, req);
    return this.platformsService.syncGames(
      dto.platform,
      dto.username,
      dto.userId,
      dto.max ?? 50,
    );
  }

  /** Store a Lichess OAuth token for private-game imports. */
  @Post('token')
  setToken(@Body() dto: PlatformTokenDto, @Req() req: AuthenticatedRequest) {
    assertSelf(dto.userId, req);
    return this.platformsService.setToken(
      dto.userId,
      dto.platform,
      dto.username,
      dto.token,
    );
  }

  @Delete('token')
  clearToken(@Body() dto: LinkAccountDto, @Req() req: AuthenticatedRequest) {
    assertSelf(dto.userId, req);
    return this.platformsService.clearToken(
      dto.userId,
      dto.platform,
      dto.username,
    );
  }
}
