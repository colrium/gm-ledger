import { Body, Controller, Get, Post } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { EngineService } from './engine.service';
import { EvaluateDto } from './dto/evaluate.dto';
import type { AppConfig } from '../config/app.config';
import type { EngineEvaluation } from './stockfish.service';
import { Public } from '../auth/public.decorator';
import { ErrorEnvelopeDto } from '../common/error-envelope.dto';

@ApiTags('engine')
@Controller('engine')
export class EngineController {
  constructor(
    private readonly engineService: EngineService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Get('health')
  @ApiOperation({ summary: 'Engine module liveness (no auth required)' })
  @ApiResponse({ status: 200, description: 'Module is wired up' })
  health(): { status: string; service: string } {
    return { status: 'ok', service: 'engine' };
  }

  @ApiBearerAuth('bearer')
  // Interactive per-position evals: the UI fires one per ply navigation, so
  // 10/min throttles legitimate use; bulk analysis goes through /analysis/:id/run.
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('evaluate')
  @ApiOperation({
    summary: 'Evaluate a single FEN position (60 req/min)',
    description: 'Scores are from the side-to-move\u2019s perspective.',
  })
  @ApiResponse({ status: 201, description: 'Engine evaluation (cp or mate, best move, PV)' })
  @ApiResponse({ status: 400, description: 'Invalid FEN', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token', type: ErrorEnvelopeDto })
  @ApiResponse({ status: 429, description: 'Rate limit exceeded', type: ErrorEnvelopeDto })
  async evaluate(@Body() dto: EvaluateDto): Promise<EngineEvaluation> {
    const appConfig = this.config.get<AppConfig>('app', { infer: true });
    return this.engineService.evaluateFen(
      dto.fen,
      dto.depth ?? appConfig?.engineDepth ?? 18,
    );
  }
}
