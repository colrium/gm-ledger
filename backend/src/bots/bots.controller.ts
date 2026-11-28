import { Body, Controller, Get, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { BotsService, type BotMove, type PublicBot } from './bots.service';
import { BotMoveDto } from './dto/bot-move.dto';
import { ErrorEnvelopeDto } from '../common/error-envelope.dto';

@ApiTags('bots')
@ApiBearerAuth('bearer')
@Controller('bots')
export class BotsController {
  constructor(private readonly botsService: BotsService) {}

  @Get()
  @ApiOperation({ summary: 'List the bots a player can be matched against' })
  @ApiResponse({ status: 200, description: 'Bot catalog (id, label, rating, description)' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  list(): PublicBot[] {
    return this.botsService.listBots();
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('move')
  @ApiOperation({
    summary: "Play the bot's reply to a position (60 req/min)",
    description:
      'Returns a legal move for the side to move, played at the bot\'s ' +
      'handicapped strength. Stateless — the caller keeps the game.',
  })
  @ApiResponse({ status: 201, description: 'Bot move (uci, san, resulting fen, rating, depth)' })
  @ApiResponse({ status: 400, description: 'Invalid FEN or the position is already over', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Unknown bot id', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 429, description: 'Rate limit exceeded', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 503, description: 'Engine unavailable or returned no legal move', type: ErrorEnvelopeDto })
  nextMove(@Body() dto: BotMoveDto): Promise<BotMove> {
    return this.botsService.nextMove({ fen: dto.fen, botId: dto.botId });
  }
}
