# GML Backend — Agent Handoff Instructions

You are picking up a milestone for the **GML backend** (NestJS API).
Read this file top-to-bottom before writing code.

## 0. Read in order

1. [`../AGENTS.md`](../AGENTS.md) — root workflow + rules
2. [`./plan.md`](./plan.md) — find your assigned milestone (first unchecked, unless told otherwise)
3. The milestone's **Notes** from previous agents (bottom of each milestone)
4. [`../README.md`](../README.md) — setup, API surface, data model

## 1. Non-negotiables

- **All chess rules and PGN/FEN parsing come from `chess.js`.** Never hand-roll
  board logic, SAN parsing, or position validation.
- **Stockfish access goes through `StockfishService`** (the UCI subprocess
  pool in `src/engine/stockfish.service.ts`). Never spawn engine processes
  from controllers/services directly; never run unbounded concurrent engine
  jobs.
- **Prisma schema changes require migrations**
  (`npx prisma migrate dev --name <change>`) and never edit applied
  migrations. Prefer additive changes.
- All external input validated with `class-validator` DTOs; the global
  `ValidationPipe` whitelists and forbids unknown properties — keep it that way.
- Feature folder layout follows Nest conventions (`module`, `service`,
  `controller`, colocated specs). No god-services.
- No secrets in git: `.env` is ignored; only `.env.example` is committed.

## 2. Environment

```bash
cd backend
cp .env.example .env
docker compose up -d          # PostgreSQL
npm install
npx prisma migrate dev        # generate/apply migrations
npm run start:dev             # http://localhost:3001/api
```

For engine work, install Stockfish (`apt install stockfish` /
`brew install stockfish`) and confirm `STOCKFISH_PATH` resolves. If the binary
is absent, engine-dependent code must degrade with clear errors, not crashes.

## 3. Working loop

1. Work only on your assigned milestone; record out-of-scope findings in the
   milestone's Notes section.
2. Check items off `[x]` only after verification (endpoint hit, test green,
   migration applied). Strike obsolete items `[-]` with a reason in Notes.
3. Tests: unit tests must not require Stockfish or Postgres (mock them);
   integration tests that need them must be skipped when the dependency is
   unavailable.
4. Before finishing, run and fix:

   ```bash
   npm run build
   npm test
   npm run lint
   ```

5. Append a dated entry to your milestone's **Notes** section: what was done,
   deviations, gotchas, and pointers for the next agent. If you added an
   endpoint, update the API table in `../README.md`.

## 4. Definition of done

- All checklist items `[x]` or `[-]` with reasons.
- Build, tests, and lint pass locally.
- Migrations (if any) committed alongside schema changes.
- Notes + README updated for the next handoff.
