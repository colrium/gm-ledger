import { Module } from '@nestjs/common';
import { AnalysisModule } from '../analysis/analysis.module';
import { EngineModule } from '../engine/engine.module';
import { BotsController } from './bots.controller';
import { BotsService } from './bots.service';
import { PlayerProfileService } from './player-profile.service';

@Module({
  imports: [EngineModule, AnalysisModule],
  controllers: [BotsController],
  providers: [BotsService, PlayerProfileService],
  exports: [BotsService, PlayerProfileService],
})
export class BotsModule {}
