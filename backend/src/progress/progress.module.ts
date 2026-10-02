import { Module } from '@nestjs/common';
import { ProgressService } from './progress.service';
import { PatternsService } from './patterns.service';
import { SuggestionsService } from './suggestions.service';
import { GoalsService } from './goals.service';
import { ProgressController } from './progress.controller';
import { GoalsController } from './goals.controller';

@Module({
  providers: [ProgressService, PatternsService, SuggestionsService, GoalsService],
  controllers: [ProgressController, GoalsController],
  exports: [ProgressService, PatternsService, SuggestionsService, GoalsService],
})
export class ProgressModule {}
