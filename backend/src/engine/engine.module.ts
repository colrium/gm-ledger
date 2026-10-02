import { Module } from '@nestjs/common';
import { EngineController } from './engine.controller';
import { EngineService } from './engine.service';
import { StockfishService } from './stockfish.service';
import { EngineGateway } from './engine.gateway';

@Module({
  controllers: [EngineController],
  providers: [StockfishService, EngineService, EngineGateway],
  exports: [EngineService, StockfishService, EngineGateway],
})
export class EngineModule {}
