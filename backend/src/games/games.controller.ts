import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { GamesService } from './games.service';
import { CreateGameDto, ListGamesQueryDto } from './dto/games.dto';
import { type AuthenticatedRequest } from '../auth/auth.guard';
import { ErrorEnvelopeDto } from '../common/error-envelope.dto';

@ApiTags('games')
@ApiBearerAuth('bearer')
@Controller('games')
export class GamesController {
  constructor(private readonly gamesService: GamesService) {}

  @Post()
  @ApiOperation({ summary: 'Store a game (PGN validated with chess.js)' })
  @ApiResponse({ status: 201, description: 'Game stored' })
  @ApiResponse({ status: 400, description: 'Invalid PGN/body', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Account belongs to another user', type: ErrorEnvelopeDto })
  async create(@Body() dto: CreateGameDto, @Req() req: AuthenticatedRequest) {
    await this.gamesService.assertAccountOwner(dto.accountId, req.user!.id);
    return this.gamesService.create({
      ...dto,
      playedAt: dto.playedAt ? new Date(dto.playedAt) : undefined,
    });
  }

  @Get()
  @ApiOperation({
    summary: "Page the caller's game library (20 per page, cursor)",
    description:
      'Without `accountId` this is one user-owned stream across every linked ' +
      'account. With `accountId` it is that account only, and ownership is ' +
      'checked. Ordered by `(playedAt, id)` (missing dates last); `nextCursor` ' +
      'is null on the last page. `take` defaults to 20 and is capped at 100.',
  })
  @ApiResponse({
    status: 200,
    description: '{ data, nextCursor } page (at most `take` rows, default 20)',
  })
  @ApiResponse({ status: 400, description: 'Malformed cursor or unsupported sort', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Account belongs to another user', type: ErrorEnvelopeDto })
  async list(@Query() query: ListGamesQueryDto, @Req() req: AuthenticatedRequest) {
    const userId = req.user!.id;
    if (query.accountId) {
      await this.gamesService.assertAccountOwner(query.accountId, userId);
    }
    return this.gamesService.list(userId, {
      accountId: query.accountId,
      take: query.take,
      cursor: query.cursor,
      platform: query.platform,
      timeClass: query.timeClass,
      result: query.result,
      opening: query.opening,
      since: query.since ? new Date(query.since) : undefined,
      until: query.until ? new Date(query.until) : undefined,
      sort: query.sort,
      dir: query.dir,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Game detail including account and analysis' })
  @ApiResponse({ status: 200, description: 'Game with relations' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Game belongs to another user', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Game not found', type: ErrorEnvelopeDto })
  findOne(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.gamesService.findOne(id, req.user!.id);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a game and its analysis' })
  @ApiResponse({ status: 200, description: '{ deleted: true }' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Game belongs to another user', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Game not found', type: ErrorEnvelopeDto })
  remove(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.gamesService.remove(id, req.user!.id);
  }
}
