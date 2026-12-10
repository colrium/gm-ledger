# GML Backend: AGENTS.md

Conventions and rules for coding agents working in `backend/`.
Read the root [`AGENTS.md`](../AGENTS.md) first for repo-wide workflow.

## Stack

- **NestJS 11** (modules per domain feature), TypeScript strict-ish.
- **Prisma + PostgreSQL** for persistence (`prisma/schema.prisma`).
- **Socket.IO** gateway for streaming analysis progress.
- **Stockfish** via UCI, managed by the `StockfishService` worker pool.
- **chess.js** for PGN parsing/validating and SAN handling.
- Swagger via `@nestjs/swagger` (available at `/api/docs`).

## Hard rules

1. **chess.js is the only chess-rules engine here too.** Parse/validate PGN
   and FEN with chess.js; never hand-roll board logic.
2. **Stockfish is spawned as a UCI subprocess** by `StockfishService`
   (`src/engine/stockfish.service.ts`). Never shell out to Stockfish in
   controllers. Never spawn unbounded processes; go through the pool.
3. Prisma schema changes require a migration:
   `npx prisma migrate dev --name <change>`. Never edit an applied
   migration file.
4. Feature folders follow Nest conventions:
   `<feature>.module.ts`, `<feature>.service.ts`, `<feature>.controller.ts`,
   specs colocated as `<feature>.service.spec.ts`.
5. Validate all external input with `class-validator` DTOs; the global
   `ValidationPipe` whitelists and forbids unknown properties.
6. Keep the `api` global prefix; all controllers register under it.
7. Avoid em dashes and unnecessary explanatory dashes in UI copy, comments,
   documentation, and agent responses. Prefer direct sentences or conventional
   punctuation that preserves the intended meaning.

## Architecture map

```
src/
  main.ts                 # bootstrap: validation, CORS, Swagger, /api prefix
  app.module.ts           # root module wiring features
  prisma/                 # PrismaService (global)
  engine/                 # StockfishService (pool), EngineService, gateway, controller
  openings/               # opening detection from SAN history + seed data
  games/                  # game storage (PGN-based) CRUD
  analysis/               # per-game analysis orchestration + persistence
  progress/               # progress snapshots/timeline aggregation
  platforms/              # chess.com + Lichess adapters, account linking, sync
  endgames/               # conversion drills from the player's own endgames
  scouting/               # opponent repertoire + prep sheet from public games
  guess/                  # guess-your-move judging against the engine
```

Read-only insight reports (heatmap, rating forecast, activity calendar, weekly
report) live in `progress/insights.service.ts` with pure builders beside it.

## Local development

```bash
cp .env.example .env
docker compose up -d        # PostgreSQL on :5432
npm install
npx prisma migrate dev
npm run start:dev           # http://localhost:3001/api
```

Stockfish must be installed (e.g. `apt install stockfish`, `brew install
stockfish`) and reachable at `STOCKFISH_PATH`.

## Before you finish

```bash
npm run build     # must pass
npm test          # unit tests must pass
npm run lint      # should pass
```

Tests that require a live Stockfish binary or database must be mocked or
skipped in CI; unit tests cover pure helpers (classification, accuracy,
opening detection, PGN parsing).
