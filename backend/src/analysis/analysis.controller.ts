import { Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AnalysisService } from './analysis.service';
import { RunAnalysisQueryDto } from './dto/analysis.dto';
import type { AuthenticatedRequest } from '../auth/auth.guard';
import { ErrorEnvelopeDto } from '../common/error-envelope.dto';

@ApiTags('analysis')
@ApiBearerAuth('bearer')
@Controller('analysis')
export class AnalysisController {
  constructor(private readonly analysisService: AnalysisService) {}

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(':gameId/run')
  @ApiOperation({
    summary: 'Run (or re-run) Stockfish analysis for a game (10 req/min)',
    description:
      'Jobs are serialized through the analysis queue and coalesced per game. ' +
      'Subscribe to the `game:{gameId}` socket room for per-ply `analyze:progress` events.',
  })
  @ApiResponse({ status: 201, description: 'Completed GameAnalysis row' })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 403, description: 'Game belongs to another user', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 404, description: 'Game not found', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 429, description: 'Rate limit exceeded', type: ErrorEnvelopeDto })
  run(
    @Param('gameId') gameId: string,
    @Query() query: RunAnalysisQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.analysisService.run(gameId, query.depth ?? 16, req.user!.id);
  }

  @Get(':gameId')
  @ApiOperation({ summary: 'Analysis result including per-move data' })
  @ApiResponse({ status: 200, description: 'GameAnalysis with ordered moves' })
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
