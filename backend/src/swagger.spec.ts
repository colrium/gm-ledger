import { Test } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { PrismaService } from './prisma/prisma.service';

interface Operation {
  summary?: string;
  responses?: Record<string, unknown>;
  security?: Array<Record<string, string[]>>;
}

// Routes that intentionally skip AuthGuard (see @Public()).
const PUBLIC_PREFIXES = [
  '/api/health',
  '/api/engine/health',
  '/api/openings',
  '/api/auth/',
];

/** Builds the real Swagger document without booting DB/engine connections. */
async function buildDocument() {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue({})
    .compile();
  const app = moduleRef.createNestApplication();
  app.setGlobalPrefix('api', { exclude: ['/'] });
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('GML API')
      .setVersion('test')
      .addBearerAuth({ type: 'http', scheme: 'bearer' })
      .build(),
  );
  await app.close();
  return document;
}

function operationsOf(document: { paths: Record<string, Record<string, Operation>> }) {
  const ops: Array<{ path: string; method: string; op: Operation }> = [];
  for (const [path, methods] of Object.entries(document.paths)) {
    for (const [method, op] of Object.entries(methods)) {
      if (method === '$ref' || !op || typeof op !== 'object') continue;
      ops.push({ path, method, op: op as Operation });
    }
  }
  return ops;
}

describe('Swagger documentation coverage', () => {
  let ops: Array<{ path: string; method: string; op: Operation }>;
  let document: {
    paths: Record<string, Record<string, Operation>>;
    components?: { securitySchemes?: Record<string, { type?: string; scheme?: string }> };
  };

  beforeAll(async () => {
    document = (await buildDocument()) as unknown as typeof document;
    ops = operationsOf(document);
  }, 60_000);

  it('registers the bearer security scheme', () => {
    expect(document.components?.securitySchemes?.bearer?.type).toBe('http');
    expect(document.components?.securitySchemes?.bearer?.scheme).toBe('bearer');
  });

  it('covers a stable route count (catches unregistered controllers)', () => {
    // 9 controllers, 27 operations as of milestone 6 — bump with new routes.
    expect(ops.length).toBeGreaterThanOrEqual(25);
  });

  it('gives every operation a summary and at least one response', () => {
    const undocumented = ops.filter(
      (o) => !o.op.summary || Object.keys(o.op.responses ?? {}).length === 0,
    );
    expect(
      undocumented.map((o) => `${o.method.toUpperCase()} ${o.path}`),
    ).toEqual([]);
  });

  it('marks every guarded route with bearer security', () => {
    const missing = ops.filter((o) => {
      if (PUBLIC_PREFIXES.some((p) => o.path.startsWith(p))) return false;
      return !(o.op.security ?? []).some((s) => 'bearer' in s);
    });
    expect(missing.map((o) => `${o.method.toUpperCase()} ${o.path}`)).toEqual([]);
  });
});
