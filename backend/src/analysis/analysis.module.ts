import { Module } from '@nestjs/common';
import { AnalysisService } from './analysis.service';
import { AnalysisQueueService } from './analysis-queue.service';
import { AnalysisController } from './analysis.controller';
import { EngineModule } from '../engine/engine.module';
import { GamesModule } from '../games/games.module';

@Module({
  imports: [EngineModule, GamesModule],
  providers: [AnalysisService, AnalysisQueueService],
  controllers: [AnalysisController],
  exports: [AnalysisService, AnalysisQueueService],
})
export class AnalysisModule {}
