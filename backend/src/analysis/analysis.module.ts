import { Module } from '@nestjs/common';
import { AnalysisService } from './analysis.service';
import { AnalysisController } from './analysis.controller';
import { EngineModule } from '../engine/engine.module';
import { GamesModule } from '../games/games.module';

@Module({
  imports: [EngineModule, GamesModule],
  providers: [AnalysisService],
  controllers: [AnalysisController],
  exports: [AnalysisService],
})
export class AnalysisModule {}
