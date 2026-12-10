import { Module } from '@nestjs/common';
import { ProgressService } from './progress.service';
import { PatternsService } from './patterns.service';
import { SuggestionsService } from './suggestions.service';
import { CoachingService } from './coaching.service';
import { DashboardService } from './dashboard.service';
import { InsightsService } from './insights.service';
import { GoalsService } from './goals.service';
import { ProgressController } from './progress.controller';
import { GoalsController } from './goals.controller';

@Module({
  providers: [
    ProgressService,
    PatternsService,
    SuggestionsService,
    CoachingService,
    DashboardService,
    InsightsService,
    GoalsService,
  ],
  controllers: [ProgressController, GoalsController],
  exports: [
    ProgressService,
    PatternsService,
    SuggestionsService,
    CoachingService,
    DashboardService,
    InsightsService,
    GoalsService,
  ],
})
export class ProgressModule {}
