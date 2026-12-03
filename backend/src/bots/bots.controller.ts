import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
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
import { BotBuildService, type PublicBotBuild } from './bot-build.service';
import { BotMoveDto } from './dto/bot-move.dto';
import { RenameBotDto } from './dto/rename-bot.dto';
import { ErrorEnvelopeDto } from '../common/error-envelope.dto';
import type { AuthenticatedRequest } from '../auth/auth.guard';

@ApiTags('bots')
@ApiBearerAuth('bearer')
@Controller('bots')
export class BotsController {
  constructor(
    private readonly botsService: BotsService,
    private readonly profiles: PlayerProfileService,
    private readonly builds: BotBuildService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List the bots a player can be matched against' })
  @ApiResponse({
    status: 200,
    description:
      'Bot catalog: four static rows, then `profile:<username>` rows the caller built or that are shared, each marked `editable`/`shared`',
  })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  async list(@Req() req: AuthenticatedRequest): Promise<PublicBot[]> {
    const profileBots = await this.profiles.list(req.user!.id);
    return [...this.botsService.listBots(), ...profileBots];
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('profile/:username')
  @HttpCode(202)
  @ApiParam({ name: 'username', description: 'chess.com or Lichess username to copy' })
  @ApiOperation({
    summary: "Start a `profile:<username>` build (5 req/min)",
    description:
      'Returns 202 with a build job. A username that is not one of the ' +
      "caller's linked accounts is imported on demand (newest 5 public games) " +
      'and analysed, then stored once as a shared bot every user can pick. ' +
      'Follow the job over the `botbuild:<jobId>` socket room ' +
      '(`bot:subscribe`) or by polling the two GET routes.',
  })
  @ApiResponse({ status: 202, description: 'Build job (jobId, stage, message)' })
  @ApiResponse({ status: 400, description: 'Bad or empty username', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 429, description: 'Rate limit exceeded', type: ErrorEnvelopeDto })
  startBuild(
    @Param('username') username: string,
    @Req() req: AuthenticatedRequest,
  ): PublicBotBuild {
    return this.builds.start(req.user!.id, username);
  }

  @Get('profile/:username/build')
  @ApiParam({ name: 'username', description: 'Username the build was started for' })
  @ApiOperation({
    summary: "The caller's newest build for a username",
    description:
      'Same shape as the socket events, so a client that missed a progress ' +
      'event (or has no socket) can still show the stage and the result.',
  })
  @ApiResponse({ status: 200, description: 'Build job for the caller' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'No build for this username', type: ErrorEnvelopeDto })
  latestBuild(
    @Param('username') username: string,
    @Req() req: AuthenticatedRequest,
  ): PublicBotBuild {
    return this.builds.latest(req.user!.id, username);
  }

  @Get('builds/:jobId')
  @ApiParam({ name: 'jobId', description: 'Job id returned when the build started' })
  @ApiOperation({ summary: 'One build job (only the user who started it)' })
  @ApiResponse({ status: 200, description: 'Build job for the caller' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: "No such job for the caller", type: ErrorEnvelopeDto })
  findBuild(
    @Param('jobId') jobId: string,
    @Req() req: AuthenticatedRequest,
  ): PublicBotBuild {
    return this.builds.find(req.user!.id, jobId);
  }

  @Patch('profile/:username')
  @ApiParam({ name: 'username', description: 'The profile bot to rename' })
  @ApiOperation({ summary: "Rename a bot the caller built" })
  @ApiResponse({ status: 200, description: '{ bot } with the new label' })
  @ApiResponse({ status: 400, description: 'Invalid label', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Shared bot, not editable by the caller', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'No such bot', type: ErrorEnvelopeDto })
  rename(
    @Param('username') username: string,
    @Body() dto: RenameBotDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.profiles.rename(req.user!.id, username, dto.label);
  }

  @Delete('profile/:username')
  @ApiParam({ name: 'username', description: 'The profile bot to delete' })
  @ApiOperation({
    summary: "Delete a bot the caller built",
    description:
      'Removes the bot only; games imported for it stay in the archive.',
  })
  @ApiResponse({ status: 200, description: '{ deleted: true }' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Shared bot, not editable by the caller', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'No such bot', type: ErrorEnvelopeDto })
  remove(
    @Param('username') username: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.profiles.remove(req.user!.id, username);
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('move')
  @ApiOperation({
    summary: "Play the bot's reply to a position (60 req/min)",
    description:
      "Returns a legal move for the side to move, played at the bot's " +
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
