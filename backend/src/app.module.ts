import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.module';
import { EngineModule } from './engine/engine.module';
import { OpeningsModule } from './openings/openings.module';
import { GamesModule } from './games/games.module';
import { AnalysisModule } from './analysis/analysis.module';
import { ProgressModule } from './progress/progress.module';
import { PlatformsModule } from './platforms/platforms.module';
import { HealthModule } from './health/health.module';
import { BotsModule } from './bots/bots.module';
import { CoachModule } from './coach/coach.module';
import { PuzzlesModule } from './puzzles/puzzles.module';
import { ReviewModule } from './review/review.module';
import { RepertoireModule } from './repertoire/repertoire.module';
import { TrainingModule } from './training/training.module';
import { EndgamesModule } from './endgames/endgames.module';
import { ScoutingModule } from './scouting/scouting.module';
import { GuessModule } from './guess/guess.module';
import { VisionModule } from './vision/vision.module';
import { AuthModule } from './auth/auth.module';
import { AdminModule } from './admin/admin.module';
import { AuthGuard } from './auth/auth.guard';
import { appConfig, type AppConfig } from './config/app.config';
import { RequestLoggingMiddleware } from './common/request-logging.middleware';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env', load: [appConfig] }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const app = config.get<AppConfig>('app', { infer: true });
        return {
          throttlers: [
            {
              name: 'default',
              ttl: app?.throttleTtlMs ?? 60_000,
              limit: app?.throttleLimit ?? 120,
            },
          ],
        };
      },
    }),
    PrismaModule,
    AuthModule,
    AdminModule,
    EngineModule,
    BotsModule,
    CoachModule,
    PuzzlesModule,
    ReviewModule,
    RepertoireModule,
    TrainingModule,
    EndgamesModule,
    ScoutingModule,
    GuessModule,
    VisionModule,
    OpeningsModule,
    GamesModule,
    AnalysisModule,
    ProgressModule,
    PlatformsModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestLoggingMiddleware).forRoutes('*');
  }
}
