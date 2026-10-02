import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { EngineModule } from './engine/engine.module';
import { OpeningsModule } from './openings/openings.module';
import { GamesModule } from './games/games.module';
import { AnalysisModule } from './analysis/analysis.module';
import { ProgressModule } from './progress/progress.module';
import { PlatformsModule } from './platforms/platforms.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),
    PrismaModule,
    EngineModule,
    OpeningsModule,
    GamesModule,
    AnalysisModule,
    ProgressModule,
    PlatformsModule,
  ],
})
export class AppModule {}
