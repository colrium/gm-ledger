import { ValidationPipe, type INestApplicationContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { HttpErrorFilter } from './common/http-error.filter';
import type { AppConfig } from './config/app.config';

/** Socket.IO ignores `app.enableCors`; give the gateway the same allow-list. */
/* class CorsIoAdapter extends IoAdapter {
  constructor(
    app: INestApplicationContext,
    private readonly origins: string[],
  ) {
    super(app);
  }

  createIOServer(port: number, options?: Record<string, unknown>) {
    return super.createIOServer(port, {
      ...options,
      cors: { origin: this.origins },
    });
  }
}
*/
class CorsIoAdapter extends IoAdapter {
    createIOServer(port: number, options?: Record<string, unknown>) {
      return super.createIOServer(port, { ...options, cors: { origin: '*' } });
    }
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api', { exclude: ['/'] });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.useGlobalFilters(new HttpErrorFilter());

  const config = app.get(ConfigService);
  const appConfig = config.get<AppConfig>('app', { infer: true });
//   const corsOrigins = appConfig?.corsOrigins ?? [
//     'http://localhost:3000',
//     'http://127.0.0.1:3000',
//   ];
  // app.enableCors({ origin: corsOrigins, credentials: true });
  app.enableCors();
  app.useWebSocketAdapter(new CorsIoAdapter(app));

  const swaggerConfig = new DocumentBuilder()
    .setTitle('GML API')
    .setDescription(
      'Grand Master Ledger — chess analysis & coaching API.\n\n' +
        'Authentication: `POST /api/auth/register` creates an account, then ' +
        '`POST /api/auth/login` with `{ username, password }` returns a bearer ' +
        'token. Click Authorize below and enter it as `Bearer <token>`. ' +
        'All endpoints except `/api/health`, `/api/engine/health`, ' +
        '`/api/openings*`, and `/api/auth/*` require it, and user-scoped ' +
        'resources are restricted to the token owner.',
    )
    .setVersion('0.2')
    .addBearerAuth(
      { type: 'http', scheme: 'bearer', bearerFormat: 'gml token' },
      'bearer',
    )
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  const port = appConfig?.port ?? 3001;
  await app.listen(port);
  console.log(`GML backend listening on http://localhost:${port}/api`);
}
bootstrap();
