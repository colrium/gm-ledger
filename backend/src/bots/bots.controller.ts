import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { BotsService, type BotMove, type PublicBot } from './bots.service';
import { PlayerProfileService, PROFILE_BOT_PREFIX } from './player-profile.service';
import { BotMoveDto } from './dto/bot-move.dto';
import { ErrorEnvelopeDto } from '../common/error-envelope.dto';
import type { AuthenticatedRequest } from '../auth/auth.guard';

@ApiTags('bots')
@ApiBearerAuth('bearer')
@Controller('bots')
export class BotsController {
  constructor(
    private readonly botsService: BotsService,
    private readonly profiles: PlayerProfileService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List the bots a player can be matched against' })
  @ApiResponse({
    status: 200,
    description:
      'Bot catalog: four static rows, then `profile:<username>` rows for the caller\'s stored profiles',
  })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  async list(@Req() req: AuthenticatedRequest): Promise<PublicBot[]> {
    const profileBots = await this.profiles.list(req.user!.id);
    return [...this.botsService.listBots(), ...profileBots];
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('profile/:username')
  @ApiParam({ name: 'username', description: 'chess.com or Lichess username in the archive' })
  @ApiOperation({
    summary: "Build a `profile:<username>` bot from the caller's archive (5 req/min)",
    description:
      'Requires at least 5 games. A rival needs public games only; up to 30 of ' +
      'their unanalysed games are queued through the normal analysis queue, so ' +
      'rebuilding later fills in the loss model.',
  })
  @ApiResponse({ status: 201, description: 'Built bot row and the number of games queued' })
  @ApiResponse({ status: 400, description: 'Bad username or too few games', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 429, description: 'Rate limit exceeded', type: ErrorEnvelopeDto })
  buildProfile(
    @Param('username') username: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<{ bot: PublicBot; queued: number }> {
    return this.profiles.build(req.user!.id, username);
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('move')
  @ApiOperation({
    summary: "Play the bot's reply to a position (60 req/min)",
    description:
      'Returns a legal move for the side to move, played at the bot\'s ' +
      'handicapped strength. Stateless — the caller keeps the game.',
  })
  @ApiResponse({
    status: 201,
    description:
      'Bot move (uci, san, resulting fen, rating, depth); a profile bot also says whether the move came from its opening tree or the engine',
  })
  @ApiResponse({ status: 400, description: 'Invalid FEN or the position is already over', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Unknown bot id', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 429, description: 'Rate limit exceeded', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 503, description: 'Engine unavailable or returned no legal move', type: ErrorEnvelopeDto })
  nextMove(
    @Body() dto: BotMoveDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<BotMove> {
    if (dto.botId.startsWith(PROFILE_BOT_PREFIX)) {
      return this.profiles.play(req.user!.id, dto.fen, dto.botId);
    }
    return this.botsService.nextMove({ fen: dto.fen, botId: dto.botId });
  }
}
