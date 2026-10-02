import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from './prisma/prisma.module';
import { EngineModule } from './engine/engine.module';
import { OpeningsModule } from './openings/openings.module';
import { GamesModule } from './games/games.module';
import { AnalysisModule } from './analysis/analysis.module';
import { ProgressModule } from './progress/progress.module';
import { PlatformsModule } from './platforms/platforms.module';
import { HealthModule } from './health/health.module';
import { appConfig } from './config/app.config';
import { RequestLoggingMiddleware } from './common/request-logging.middleware';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env', load: [appConfig] }),
    ScheduleModule.forRoot(),
    PrismaModule,
    EngineModule,
    OpeningsModule,
    GamesModule,
    AnalysisModule,
    ProgressModule,
    PlatformsModule,
    HealthModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestLoggingMiddleware).forRoutes('*');
  }
}
