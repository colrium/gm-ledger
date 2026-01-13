import { Module } from '@nestjs/common';
import { EngineService } from './engine.service';
import { EngineGateway } from './engine/engine.gateway';

@Module({
  providers: [EngineService, EngineGateway]
})
export class EngineModule {}
