import { Module } from '@nestjs/common';
import { AnalysisService } from './analysis.service';
import { AnalysisQueueService } from './analysis-queue.service';
import { AnalysisController } from './analysis.controller';
import { EngineModule } from '../engine/engine.module';
import { GamesModule } from '../games/games.module';
import { ProgressModule } from '../progress/progress.module';

@Module({
  imports: [EngineModule, GamesModule, ProgressModule],
  providers: [AnalysisService, AnalysisQueueService],
  controllers: [AnalysisController],
  exports: [AnalysisService, AnalysisQueueService],
})
export class AnalysisModule {}
