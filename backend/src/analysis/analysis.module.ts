import { Module } from '@nestjs/common';
import { AnalysisService } from './analysis.service';
import { AnalysisQueueService } from './analysis-queue.service';
import { AnalysisController } from './analysis.controller';
import { ANALYSIS_STARTER } from './analysis-starter';
import { AnalysisEventsService } from './analysis-events.service';
import { EngineModule } from '../engine/engine.module';
import { EngineGateway } from '../engine/engine.gateway';
import { AuthModule } from '../auth/auth.module';
import { GamesModule } from '../games/games.module';
import { ProgressModule } from '../progress/progress.module';
import { ReviewModule } from '../review/review.module';

@Module({
  imports: [EngineModule, AuthModule, GamesModule, ProgressModule, ReviewModule],
  providers: [
    AnalysisService,
    AnalysisQueueService,
    AnalysisEventsService,
    // The gateway lives here, not in EngineModule: it starts runs through
    // AnalysisService, but progress goes through AnalysisEventsService, so
    // the dependency graph is one-way and needs no circular forwardRef.
    { provide: ANALYSIS_STARTER, useExisting: AnalysisService },
    EngineGateway,
  ],
  controllers: [AnalysisController],
  exports: [AnalysisService, AnalysisQueueService],
})
export class AnalysisModule {}
