# GML Backend — Milestone Plan

Ordered milestones for the NestJS API. Agents implement **one milestone per
handoff**, check items off, and leave notes in each milestone's Notes section.
See [`../AGENTS.md`](../AGENTS.md) for the workflow and
[`instructions.md`](./instructions.md) for standing rules.

Legend: `[ ]` todo · `[x]` done (verified) · `[-]` struck through (explain why in Notes)

---

## Milestone 0 — Scaffold & core services ✅ *done in initial setup*

- [x] NestJS 11 project: `main.ts` (validation, CORS, Swagger), root module
- [x] Prisma + PostgreSQL schema (User, PlatformAccount, Game, GameAnalysis, MoveAnalysis, ProgressSnapshot, CoachingGoal, Opening)
- [x] `docker-compose.yml` for local Postgres; `.env.example`
- [x] `StockfishService`: UCI subprocess pool with FIFO queue
- [x] `EngineService`: FEN evaluation, SAN-game analysis, centipawn loss, classification, accuracy
- [x] `EngineGateway`: Socket.IO progress streaming (`analyze:request/progress/complete/error`)
- [x] `OpeningsService`: seed opening lines + SAN prefix detection (chess.js-validated)
- [x] `GamesService`: PGN-validated game CRUD
- [x] `AnalysisService`: persists per-move + aggregate analysis
- [x] `PlatformsService`: chess.com + Lichess adapters, account link, game sync
- [x] Unit specs for engine helpers and opening detection

**Notes**: Classification thresholds are heuristic (0/10/25/50/100/250 cp).
Lichess adapter parses PGN streams; chess.com adapter walks monthly archives.
Neither is authenticated — sync works for public games only.

---

## Milestone 1 — Ground truth: migrations, config & CI

- [x] Run `npx prisma migrate dev` and commit the initial migration SQL
- [x] Add seed script (`prisma/seed.ts`): dev user, sample games, opening lines → DB
- [x] Config module: replace `process.env` reads with `@nestjs/config` `ConfigService` typed config
- [x] Global `ValidationPipe` + `class-validator` DTOs for **every** endpoint (audit & complete)
- [x] Request logging middleware + structured error filter (consistent error envelope)
- [x] GitHub Actions CI: lint, build, unit tests on PR (Postgres service container for integration specs)
- [x] Health check endpoint (`/api/health`) with DB + engine ping

**Acceptance**: fresh clone → `docker compose up` → migrate → seed → `npm run start:dev` works with zero manual fixes; CI is green.

**Notes**:
- 2026-10-02: all items done. Migration SQL generated offline via
  `prisma migrate diff --from-empty` (no live Postgres in this env) into
  `prisma/migrations/20261002000000_init/` — apply with `migrate deploy/dev`
  where a DB is available. Typed config in `src/config/app.config.ts`
  (`app:` namespace); `main.ts` + `StockfishService` now read `ConfigService`.
  DTOs added for engine/games/analysis/progress/openings/platforms; wired
  missing `EngineController` into `EngineModule`. New `HealthModule`
  (`GET /api/health` → DB `SELECT 1` + engine pool status). New
  `RequestLoggingMiddleware` + `HttpErrorFilter` envelope
  `{statusCode,message,error,path,timestamp}`. CI at
  `.github/workflows/backend-ci.yml`. Also fixed pre-existing issues:
  `eslint.config.mjs` converted to ESM (was crashing lint), lichess adapter
  `require('chess.js')` → ESM import, unused-var lint errors. `prisma.seed`
  set to `ts-node prisma/seed.ts`. build/test/lint all pass.

---

## Milestone 2 — Analysis pipeline hardening

- [x] Replace sequential per-ply evaluation with a queued job runner (BullMQ + Redis, or in-process queue if Redis is too heavy for now — document choice)
- [x] Incremental analysis: reuse cached evals for positions already analyzed (cache table keyed by FEN+depth)
- [x] Robust UCI handling: `readyok` handshake, `bestmove` parsing, worker crash recovery + respawn
- [x] Progress streaming: emit per-ply `analyze:progress` events during REST-triggered runs too (broadcast room per gameId)
- [x] Accuracy formula review: compare with Lichess/chess.com-style accuracy, document chosen model in `docs/accuracy.md`
- [x] Opening detection integration: store `openingName` on Game at import time (from adapters) and backfill via OpeningsService
- [x] Integration test: analyze a short PGN end-to-end against a real Stockfish binary (skipped when binary absent)

**Acceptance**: analysis of a 40-move game completes reliably, streams progress, survives a worker crash, and re-running is fast due to caching.

**Notes**:
- 2026-10-02: all items done. Queue choice: in-process FIFO
  `AnalysisQueueService` (concurrency 1, per-gameId coalescing) — no
  Redis/BullMQ; rationale documented in the service header (single replica,
  engine pool is the real bottleneck; swap behind the same `enqueue` API if
  we scale out). `EvalCache` model (`@@unique([fen, depth])`, side-to-move
  cp/mate + bestMove + PV) with migration
  `prisma/migrations/20261002000001_eval_cache/`; `EngineService`
  consults/stores it best-effort (DB blips never fail analysis) and reports
  `cacheHitRate`. `StockfishService` rewritten: `uci`/`isready` handshake
  gates jobs, per-line routing (PV1-only MultiPV), `(none)` bestmove guard,
  `stop` budget timer + 120s hard timeout, crash respawn via `onCrash`.
  Progress: `EngineGateway` gained `analyze:subscribe` rooms
  (`game:{gameId}`) + `emitProgress/emitComplete`; `AnalysisService.run`
  goes through the queue and streams per-ply for REST runs too (WS gateway
  also validates its DTO now). Accuracy model documented in
  `docs/accuracy.md` (CPL-decay curve + Lichess/chess.com comparison).
  Openings: `PlatformsService` fills missing `openingName` at import,
  `backfillOpenings()` + `npm run openings:backfill` script.
  `src/analysis/analysis.integration.spec.ts` runs Scholar's-mate vs a real
  binary, `describe.skip` when absent (verified: 1 skipped locally).
  build/test/lint pass.

---

## Milestone 3 — Platform import completeness

- [x] Auth-aware imports: chess.com API is public but rate-limited — add backoff; Lichess OAuth token flow (settings-stored token) for private games
- [x] Incremental sync: track last-sync cursor per account; import only new games
- [x] Webhook/trigger-friendly `POST /api/platforms/sync` idempotency (skip games already present — verify unique constraints)
- [x] Result normalization fix: `WIN` from the *user's* perspective (per-account), not White's
- [x] Store time-class-consistent stats; reject variants (`Chess960` etc.) behind a feature flag
- [x] Backfill script: import a user's full archive (paginated, throttled)

**Acceptance**: linking a real chess.com account and syncing twice imports each game exactly once with correct user-perspective results.

**Notes**:
- 2026-10-02: all items done. `PlatformAccount` gained `lichessToken`,
  `lastSyncAt`, `lastSyncExternalId` (migration
  `20261002000002_platform_sync`). chess.com: walks the player's archive
  list (not hardcoded months), month-filtered by cursor, 1.2s politeness gap,
  exponential backoff on 429/5xx honouring `Retry-After`. Lichess: stored
  per-account OAuth token (`POST/DELETE /api/platforms/token`) sent as
  Bearer for private games, `since` cursor param, rate-limit surfaces as an
  explicit error. Sync is idempotent: pre-check on the
  `@@unique([platform, externalId])` target counts existing games as
  `skipped` (previously every upsert counted as `imported`), cursor advances
  only to games seen this run. Results: adapters now report White-centric
  outcomes (fixed Lichess mapping `0-1`→`WIN` bug and chess.com side
  confusion); `toUserPerspective()` flips WIN/LOSS for Black, symmetric
  DRAW/UNKNOWN — covered by `platforms.service.spec.ts` (6 tests).
  Variants: `NormalizedGame.variant` gated by `ALLOW_VARIANTS` (default
  false) via typed `app.allowVariants`. Time classes: chess.com mapping
  extended (`daily`/`correspondence`), Lichess `-` time control → UNKNOWN.
  Backfill: `npm run platforms:backfill -- --userId=.. --platform=..
  --username=..` loops `syncGames` until a pass imports nothing (50-pass cap).
  build/test/lint pass (13 passed, 1 integration skipped).

---

## Milestone 4 — Progress & coaching intelligence

- [ ] Snapshot job: nightly (or on-sync) aggregation → `ProgressSnapshot` per user
- [ ] Pattern detection service: recurring blunder squares, phase (opening/middlegame/endgame) loss profile, opening performance table
- [ ] Suggestion engine v1: rule-based prioritized suggestions (e.g. "blunders cluster in time trouble → fix clock usage"), persisted as `CoachingGoal` seeds
- [ ] REST endpoints for frontend Milestone 4: patterns, suggestions, goal CRUD
- [ ] Pagination + filtering on game list (cursor-based)

**Acceptance**: `/api/progress/summary` for a synced user returns data the frontend dashboard can render without further transformation.

**Notes**:
- (agent handoff notes go here)

---

## Milestone 5 — Production readiness

- [ ] Dockerfile (multi-stage) + compose prod profile (api + postgres + migrator)
- [ ] Rate limiting (`@nestjs/throttler`) on import/analysis endpoints
- [ ] Auth (session or JWT) — minimal user model with email login; scope resources to user
- [ ] Logging: request IDs, engine job logs; log rotation
- [ ] Load sanity: concurrent analysis of 5 games (pool of 2) — document queue latency
- [ ] Backup/restore runbook for Postgres volume

**Acceptance**: `docker compose up` prod profile serves the API with rate limits and auth; runbook reviewed.

**Notes**:
- (agent handoff notes go here)
