import { Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AnalysisService } from './analysis.service';
import { RunAnalysisQueryDto } from './dto/analysis.dto';
import type { AuthenticatedRequest } from '../auth/auth.guard';

@ApiTags('analysis')
@Controller('analysis')
export class AnalysisController {
  constructor(private readonly analysisService: AnalysisService) {}

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(':gameId/run')
  run(
    @Param('gameId') gameId: string,
    @Query() query: RunAnalysisQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.analysisService.run(gameId, query.depth ?? 16, req.user!.id);
  }

  @Get(':gameId')
  findOne(@Param('gameId') gameId: string, @Req() req: AuthenticatedRequest) {
    return this.analysisService.findOne(gameId, req.user!.id);
  }

  @Get(':gameId/moves')
  moveBreakdown(@Param('gameId') gameId: string, @Req() req: AuthenticatedRequest) {
    return this.analysisService.moveBreakdown(gameId, req.user!.id);
  }
}
