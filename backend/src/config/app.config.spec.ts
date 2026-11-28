import { appConfig } from './app.config';

type Env = NodeJS.ProcessEnv;

describe('appConfig.databaseUrl', () => {
  const original: Env = { ...process.env };

  function build(env: Env) {
    for (const key of Object.keys(process.env)) delete process.env[key];
    Object.assign(process.env, env);
    return appConfig();
  }

  afterEach(() => {
    for (const key of Object.keys(process.env)) delete process.env[key];
    Object.assign(process.env, original);
  });

  it('uses DATABASE_URL when set', () => {
    const cfg = build({ DATABASE_URL: 'postgresql://u:p@db:5432/app?schema=public' });
    expect(cfg.databaseUrl).toBe('postgresql://u:p@db:5432/app?schema=public');
  });

  it('composes a URL from split DATABASE_* vars', () => {
    const cfg = build({
      DATABASE_HOST: 'localhost',
      DATABASE_PORT: '5432',
      DATABASE_USER: 'gml',
      DATABASE_PASSWORD: 'gml',
      DATABASE_NAME: 'gml',
    });
    expect(cfg.databaseUrl).toBe(
      'postgresql://gml:gml@localhost:5432/gml?schema=public',
    );
  });

  it('url-encodes credentials from split vars', () => {
    const cfg = build({
      DATABASE_HOST: 'db',
      DATABASE_USER: 'gml user',
      DATABASE_PASSWORD: 'p@ss/word',
      DATABASE_NAME: 'gml',
    });
    expect(cfg.databaseUrl).toBe(
      'postgresql://gml%20user:p%40ss%2Fword@db:5432/gml?schema=public',
    );
  });

  it('omits the password segment when DATABASE_PASSWORD is empty', () => {
    const cfg = build({ DATABASE_HOST: 'db', DATABASE_USER: 'gml', DATABASE_NAME: 'gml' });
    expect(cfg.databaseUrl).toBe('postgresql://gml@db:5432/gml?schema=public');
  });

  it('falls back to the local dev default with no Postgres env at all', () => {
    const cfg = build({});
    expect(cfg.databaseUrl).toBe(
      'postgresql://gml:gml@localhost:5432/gml?schema=public',
    );
  });
});