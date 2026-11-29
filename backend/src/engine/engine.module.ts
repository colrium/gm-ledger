import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { EngineController } from './engine.controller';
import { EngineService } from './engine.service';
import { StockfishService } from './stockfish.service';
import { EngineGateway } from './engine.gateway';
import { EvalCacheMaintenanceService } from './eval-cache-maintenance.service';

@Module({
  imports: [AuthModule],
  controllers: [EngineController],
  providers: [
    StockfishService,
    EngineService,
    EngineGateway,
    EvalCacheMaintenanceService,
  ],
  exports: [EngineService, StockfishService, EngineGateway],
})
export class EngineModule {}
