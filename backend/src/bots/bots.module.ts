import { Module } from '@nestjs/common';
import { AnalysisModule } from '../analysis/analysis.module';
import { AuthModule } from '../auth/auth.module';
import { EngineModule } from '../engine/engine.module';
import { PlatformsModule } from '../platforms/platforms.module';
import { BotsController } from './bots.controller';
import { BotsService } from './bots.service';
import { BotBuildEventsService } from './bot-build.events';
import { BotBuildGateway } from './bot-build.gateway';
import { BotBuildService } from './bot-build.service';
import { PlayerProfileService } from './player-profile.service';

@Module({
  imports: [EngineModule, AnalysisModule, PlatformsModule, AuthModule],
  controllers: [BotsController],
  providers: [
    BotsService,
    PlayerProfileService,
    BotBuildService,
    BotBuildEventsService,
    // The gateway starts no builds itself: it only subscribes clients to the
    // jobs BotBuildService owns, and its handshake uses the auth service.
    BotBuildGateway,
  ],
  exports: [BotsService, PlayerProfileService, BotBuildService],
})
export class BotsModule {}
