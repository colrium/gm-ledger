import { Module } from '@nestjs/common';
import { EngineModule } from '../engine/engine.module';
import { EndgamesController } from './endgames.controller';
import { EndgamesService } from './endgames.service';

@Module({
  imports: [EngineModule],
  controllers: [EndgamesController],
  providers: [EndgamesService],
  exports: [EndgamesService],
})
export class EndgamesModule {}
