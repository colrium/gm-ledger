import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsFEN } from './is-fen.decorator';
import { EngineService } from './engine.service';
import type { EngineEvaluation } from './stockfish.service';

class EvaluateDto {
  @IsFEN()
  fen!: string;

  depth?: number;
}

@ApiTags('engine')
@Controller('engine')
export class EngineController {
  constructor(private readonly engineService: EngineService) {}

  @Get('health')
  health(): { status: string; service: string } {
    return { status: 'ok', service: 'engine' };
  }

  @Post('evaluate')
  async evaluate(@Body() dto: EvaluateDto): Promise<EngineEvaluation> {
    return this.engineService.evaluateFen(dto.fen, dto.depth ?? 18);
  }
}
