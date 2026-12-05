import { Body, Controller, Delete, Get, Param, Post, Query, Req } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ApiProperty } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min, MinLength } from 'class-validator';
import { PlatformsService } from './platforms.service';
import { assertSelf, type AuthenticatedRequest } from '../auth/auth.guard';
import { ErrorEnvelopeDto } from '../common/error-envelope.dto';
import { withoutAccountSecret } from '../common/public-account';

class LinkAccountDto {
  @ApiProperty({ description: 'Must equal the token owner id' })
  @IsString()
  userId!: string;

  @ApiProperty({ enum: ['CHESS_COM', 'LICHESS'] })
  @IsIn(['CHESS_COM', 'LICHESS'])
  platform!: 'CHESS_COM' | 'LICHESS';

  @ApiProperty({ minLength: 2, example: 'hikaru' })
  @IsString()
  @MinLength(2)
  username!: string;
}

class SyncGamesDto {
  @ApiProperty({ enum: ['CHESS_COM', 'LICHESS'] })
  @IsIn(['CHESS_COM', 'LICHESS'])
  platform!: 'CHESS_COM' | 'LICHESS';

  @ApiProperty({ minLength: 2 })
  @IsString()
  @MinLength(2)
  username!: string;

  @ApiProperty({ description: 'Must equal the token owner id' })
  @IsString()
  userId!: string;
}

class PlatformTokenDto extends LinkAccountDto {
  @ApiProperty({ minLength: 8, description: 'Lichess OAuth personal token' })
  @IsString()
  @MinLength(8)
  token!: string;
}

class ListAccountsQueryDto {
  @ApiProperty({ description: 'Must equal the token owner id' })
  @IsString()
  userId!: string;

  @ApiProperty({ required: false, minimum: 1, maximum: 50, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  take?: number;
}

@ApiTags('platforms')
@ApiBearerAuth('bearer')
@Controller('platforms')
export class PlatformsController {
  constructor(private readonly platformsService: PlatformsService) {}

  @Get()
  @ApiOperation({
    summary: "List the token owner's linked platform accounts",
    description:
      'Server truth for Settings: id, platform, username, last sync cursor ' +
      'and how many games were imported through the account. Tokens are ' +
      'never included.',
  })
  @ApiResponse({ status: 200, description: 'Linked accounts, oldest first, with gameCount (20 by default, max 50)' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Cross-user access is not allowed', type: ErrorEnvelopeDto })
  list(@Query() query: ListAccountsQueryDto, @Req() req: AuthenticatedRequest) {
    assertSelf(query.userId, req);
    return this.platformsService.listAccounts(query.userId, query.take);
  }

  @Get('bot-archives')
  @ApiOperation({
    summary: 'List the bot archives kept apart from linked accounts',
    description:
      'Games imported by a "play like a player" build live in a bot ' +
      'archive. Settings lists those rows separately; they are never a ' +
      'linked account and never feed the library, progress, repertoire ' +
      'or dashboard.',
  })
  @ApiResponse({ status: 200, description: 'Bot archives with gameCount and shared' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  listBotArchives(@Req() req: AuthenticatedRequest) {
    return this.platformsService.listBotArchives(req.user!.id);
  }

  @Post('link')
  @ApiOperation({ summary: 'Link a chess.com/Lichess account (idempotent)' })
  @ApiResponse({ status: 201, description: 'PlatformAccount row' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Cross-user access is not allowed', type: ErrorEnvelopeDto })
  async link(@Body() dto: LinkAccountDto, @Req() req: AuthenticatedRequest) {
    assertSelf(dto.userId, req);
    const account = await this.platformsService.linkAccount(
      dto.userId,
      dto.platform,
      dto.username,
    );
    return withoutAccountSecret(account);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('sync')
  @ApiOperation({
    summary: "Import a player's games from a platform (10 req/min)",
    description:
      'The first sync imports the whole archive (every chess.com monthly ' +
      'archive); later syncs are incremental via the per-account cursor. ' +
      'Idempotent: already-imported games are skipped.',
  })
  @ApiResponse({ status: 201, description: '{ imported, skipped } counts' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Cross-user access is not allowed', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'No such player on the platform', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 429, description: 'Rate limit exceeded', type: ErrorEnvelopeDto })
  async sync(@Body() dto: SyncGamesDto, @Req() req: AuthenticatedRequest) {
    assertSelf(dto.userId, req);
    return this.platformsService.syncGames(dto.platform, dto.username, dto.userId);
  }

  @Post('token')
  @ApiOperation({ summary: 'Store a Lichess OAuth token for private-game imports' })
  @ApiResponse({ status: 201, description: 'Updated PlatformAccount (token not echoed)' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Cross-user access is not allowed', type: ErrorEnvelopeDto })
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
  @ApiOperation({ summary: 'Remove the stored platform token' })
  @ApiResponse({ status: 400, description: 'Invalid body', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 200, description: 'Updated PlatformAccount' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Cross-user access is not allowed', type: ErrorEnvelopeDto })
  clearToken(@Body() dto: LinkAccountDto, @Req() req: AuthenticatedRequest) {
    assertSelf(dto.userId, req);
    return this.platformsService.clearToken(
      dto.userId,
      dto.platform,
      dto.username,
    );
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Unlink a platform account and its imported games',
    description:
      'Deletes the account row; the games imported through it cascade away ' +
      'with it. Returns the number of games removed.',
  })
  @ApiResponse({ status: 200, description: '{ deleted: true, gamesDeleted }' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Cross-user access is not allowed', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Account not found', type: ErrorEnvelopeDto })
  remove(
    @Param('id') id: string,
    @Query('userId') userId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    assertSelf(userId, req);
    return this.platformsService.unlinkAccount(userId, id);
  }
}
