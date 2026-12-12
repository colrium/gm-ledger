import {
  Body,
  Controller,
  Get,
  HttpCode,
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
import { Throttle } from '@nestjs/throttler';
import { AnalysisService } from './analysis.service';
import { RunAnalysisQueryDto, RunBatchDto } from './dto/analysis.dto';
import type { AuthenticatedRequest } from '../auth/auth.guard';
import { ErrorEnvelopeDto } from '../common/error-envelope.dto';

@ApiTags('analysis')
@ApiBearerAuth('bearer')
@Controller('analysis')
export class AnalysisController {
  constructor(private readonly analysisService: AnalysisService) {}

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(':gameId/run')
  @HttpCode(202)
  @ApiOperation({
    summary: 'Queue (or re-run) Stockfish analysis for a game (10 req/min)',
    description:
      'Returns 202 with the PENDING/RUNNING GameAnalysis row immediately. ' +
      'Jobs are serialized through the analysis queue and coalesced per game; ' +
      'follow the run with GET /api/analysis/:gameId or the `game:{gameId}` ' +
      'socket room (`analyze:progress` / `analyze:complete`).',
  })
  @ApiResponse({
    status: 202,
    description: 'Analysis queued; poll GET /api/analysis/:gameId for status',
  })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Game belongs to another user', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Game not found', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 429, description: 'Rate limit exceeded', type: ErrorEnvelopeDto })
  start(
    @Param('gameId') gameId: string,
    @Query() query: RunAnalysisQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.analysisService.start(gameId, query.depth ?? 16, req.user!.id);
  }

  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @Post('batch')
  @HttpCode(202)
  @ApiOperation({
    summary: 'Queue analysis for up to 20 games (3 req/min)',
    description:
      'Each game is ownership-checked and queued on the same serialized ' +
      'analysis queue; the response reports what was queued.',
  })
  @ApiResponse({ status: 202, description: '{ queued, analyses: [{ gameId, status }] }' })
  @ApiResponse({ status: 400, description: 'Invalid body', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'A game belongs to another user', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'A game was not found', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 429, description: 'Rate limit exceeded', type: ErrorEnvelopeDto })
  startBatch(@Body() dto: RunBatchDto, @Req() req: AuthenticatedRequest) {
    return this.analysisService.startMany(
      dto.gameIds,
      dto.depth ?? 16,
      req.user!.id,
    );
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(':gameId/cancel')
  @HttpCode(202)
  @ApiOperation({
    summary: 'Cancel an in-flight analysis run (10 req/min)',
    description:
      'Aborts the queued/running job for this game. The row becomes CANCELLED ' +
      '(no results are kept). `cancelled: false` means nothing was in flight.',
  })
  @ApiResponse({ status: 202, description: '{ cancelled: boolean }' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Game belongs to another user', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Game not found', type: ErrorEnvelopeDto })
  cancel(@Param('gameId') gameId: string, @Req() req: AuthenticatedRequest) {
    return this.analysisService.cancel(gameId, req.user!.id);
  }

  @Get(':gameId')
  @ApiOperation({ summary: 'Analysis result including per-move data' })
  @ApiResponse({ status: 200, description: 'GameAnalysis with ordered moves; completed runs also carry ratingWhite/ratingBlack (estimated rating from average centipawn loss, see docs/accuracy.md)' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Game belongs to another user', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'No analysis for this game', type: ErrorEnvelopeDto })
  findOne(@Param('gameId') gameId: string, @Req() req: AuthenticatedRequest) {
    return this.analysisService.findOne(gameId, req.user!.id);
  }

  @Get(':gameId/moves')
  @ApiOperation({ summary: 'Move-level breakdown for eval charts' })
  @ApiResponse({ status: 200, description: 'Per-ply eval, loss, and classification' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Game belongs to another user', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'No analysis for this game', type: ErrorEnvelopeDto })
  moveBreakdown(@Param('gameId') gameId: string, @Req() req: AuthenticatedRequest) {
    return this.analysisService.moveBreakdown(gameId, req.user!.id);
  }
}
