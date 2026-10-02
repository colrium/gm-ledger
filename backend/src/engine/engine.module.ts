import { Module } from '@nestjs/common';
import { EngineService } from './engine.service';
import { StockfishService } from './stockfish.service';
import { EngineGateway } from './engine.gateway';

@Module({
  providers: [StockfishService, EngineService, EngineGateway],
  exports: [EngineService, StockfishService],
})
export class EngineModule {}
