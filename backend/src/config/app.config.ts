import { registerAs } from '@nestjs/config';

export interface AppConfig {
  port: number;
  corsOrigins: string[];
  databaseUrl: string;
  stockfishPath: string;
  engineDepth: number;
  engineHashMb: number;
  engineThreads: number;
  enginePoolSize: number;
  /** Import non-standard variants (Chess960, etc.) when true. */
  allowVariants: boolean;
}

function parseNumber(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return value === undefined || value === '' || Number.isNaN(n)
    ? fallback
    : n;
}

/** Typed application config. All `process.env` reads belong here. */
export const appConfig = registerAs(
  'app',
  (): AppConfig => ({
    port: parseNumber(process.env.PORT, 3001),
    corsOrigins: (process.env.CORS_ORIGIN ?? 'http://localhost:3000')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    databaseUrl:
      process.env.DATABASE_URL ??
      'postgresql://gml:gml@localhost:5432/gml?schema=public',
    stockfishPath: process.env.STOCKFISH_PATH ?? 'stockfish',
    engineDepth: parseNumber(process.env.ENGINE_DEPTH, 18),
    engineHashMb: parseNumber(process.env.ENGINE_HASH_MB, 256),
    engineThreads: parseNumber(process.env.ENGINE_THREADS, 2),
    enginePoolSize: parseNumber(process.env.ENGINE_POOL_SIZE, 2),
    allowVariants: (process.env.ALLOW_VARIANTS ?? 'false') === 'true',
  }),
);

export type AppConfigKey = 'app';
