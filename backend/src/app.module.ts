import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { EngineModule } from './engine/engine.module';
import { TrainingModule } from './training/training.module';
import { OpeningsModule } from './openings/openings.module';
import { ProgressModule } from './progress/progress.module';

@Module({
  imports: [EngineModule, TrainingModule, OpeningsModule, ProgressModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
