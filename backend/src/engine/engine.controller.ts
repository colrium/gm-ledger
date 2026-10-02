import { Body, Controller, Get, Post } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/public.decorator';
import { EngineService } from './engine.service';
import { EvaluateDto } from './dto/evaluate.dto';
import type { AppConfig } from '../config/app.config';
import type { EngineEvaluation } from './stockfish.service';

@ApiTags('engine')
@Controller('engine')
export class EngineController {
  constructor(
    private readonly engineService: EngineService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Get('health')
  health(): { status: string; service: string } {
    return { status: 'ok', service: 'engine' };
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('evaluate')
  async evaluate(@Body() dto: EvaluateDto): Promise<EngineEvaluation> {
    const appConfig = this.config.get<AppConfig>('app', { infer: true });
    return this.engineService.evaluateFen(
      dto.fen,
      dto.depth ?? appConfig?.engineDepth ?? 18,
    );
  }
}
