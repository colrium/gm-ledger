import { Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AnalysisService } from './analysis.service';
import { RunAnalysisQueryDto } from './dto/analysis.dto';

@ApiTags('analysis')
@Controller('analysis')
export class AnalysisController {
  constructor(private readonly analysisService: AnalysisService) {}

  @Post(':gameId/run')
  run(@Param('gameId') gameId: string, @Query() query: RunAnalysisQueryDto) {
    return this.analysisService.run(gameId, query.depth ?? 16);
  }

  @Get(':gameId')
  findOne(@Param('gameId') gameId: string) {
    return this.analysisService.findOne(gameId);
  }

  @Get(':gameId/moves')
  moveBreakdown(@Param('gameId') gameId: string) {
    return this.analysisService.moveBreakdown(gameId);
  }
}
