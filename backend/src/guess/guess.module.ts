import { Module } from '@nestjs/common';
import { EngineModule } from '../engine/engine.module';
import { GuessController } from './guess.controller';
import { GuessService } from './guess.service';

@Module({
  imports: [EngineModule],
  controllers: [GuessController],
  providers: [GuessService],
  exports: [GuessService],
})
export class GuessModule {}
