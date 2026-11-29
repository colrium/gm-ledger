import { registerAs } from '@nestjs/config';
import { availableParallelism } from 'node:os';

export interface AppConfig {
	port: number;
	corsOrigins: string[];
	databaseUrl: string;
	stockfishPath: string;
	engineDepth: number;
	engineHashMb: number;
	engineThreads: number;
	enginePoolSize: number;
	/** Age after which cached evaluations are pruned (nightly job). */
	evalCacheTtlDays: number;
	/** Import non-standard variants (Chess960, etc.) when true. */
	allowVariants: boolean;
	/** HMAC secret for login tokens (set APP_SECRET in production). */
	authSecret: string;
	/** Login token lifetime in hours. */
	authTokenTtlHours: number;
	/** Default rate-limit window/limit (throttler). */
	throttleTtlMs: number;
	throttleLimit: number;
	/** Stricter limit for import/analysis endpoints. */
	throttleStrictLimit: number;
}

function parseNumber(value: string | undefined, fallback: number): number {
	const n = Number(value);
	return value === undefined || value === '' || Number.isNaN(n)
		? fallback
		: n;
}

/**
 * Prisma connection string. `DATABASE_URL` wins; otherwise fall back to the
 * split `DATABASE_HOST`/`_PORT`/`_USER`/`_PASSWORD`/`_NAME` vars, then to the
 * local dev default. Prisma reads `env("DATABASE_URL")` directly, so the
 * resolved value is passed to the client as `datasourceUrl`.
 */
function resolveDatabaseUrl(): string {
	const explicit = process.env.DATABASE_URL;
	if (explicit) return explicit;

	const host = process.env.DATABASE_HOST;
	const name = process.env.DATABASE_NAME;
	if (host && name) {
		const user = encodeURIComponent(process.env.DATABASE_USER ?? 'gml');
		const password = process.env.DATABASE_PASSWORD ?? '';
		const credentials = password
			? `${user}:${encodeURIComponent(password)}@`
			: `${user}@`;
		const port = process.env.DATABASE_PORT ?? '5432';
		return `postgresql://${credentials}${host}:${port}/${name}?schema=public`;
	}

	return 'postgresql://gml:gml@localhost:5432/gml?schema=public';
}

/** Typed application config. All `process.env` reads belong here. */
export const appConfig = registerAs('app', (): AppConfig => {
	// One single-threaded engine per core is faster than a few multi-threaded
	// engines for game review: positions are independent, while Stockfish's
	// threads share one search and scale poorly at the depths used here.
	const cores = Math.max(1, availableParallelism());
	return {
		port: parseNumber(process.env.PORT, 3001),
		corsOrigins: (
			process.env.CORS_ORIGIN ??
			'http://localhost:3000,http://127.0.0.1:3000'
		)
			.split(',')
			.map((o) => o.trim())
			.filter(Boolean),
		databaseUrl: resolveDatabaseUrl(),
		stockfishPath: process.env.STOCKFISH_PATH ?? 'stockfish',
		engineDepth: parseNumber(process.env.ENGINE_DEPTH, 18),
		engineHashMb: parseNumber(process.env.ENGINE_HASH_MB, 128),
		engineThreads: parseNumber(process.env.ENGINE_THREADS, 1),
		enginePoolSize: parseNumber(
			process.env.ENGINE_POOL_SIZE,
			Math.min(8, cores),
		),
		evalCacheTtlDays: parseNumber(process.env.EVAL_CACHE_TTL_DAYS, 90),
		allowVariants: (process.env.ALLOW_VARIANTS ?? 'false') === 'true',
		authSecret: process.env.APP_SECRET ?? 'dev-secret-change-me',
		authTokenTtlHours: parseNumber(
			process.env.AUTH_TOKEN_TTL_HOURS,
			24 * 30,
		),
		throttleTtlMs: parseNumber(process.env.THROTTLE_TTL_MS, 60_000),
		throttleLimit: parseNumber(process.env.THROTTLE_LIMIT, 120),
		throttleStrictLimit: parseNumber(process.env.THROTTLE_STRICT_LIMIT, 10),
	};
});

export type AppConfigKey = 'app';
