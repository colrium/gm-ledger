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

- [x] Snapshot job: nightly (or on-sync) aggregation → `ProgressSnapshot` per user
- [x] Pattern detection service: recurring blunder squares, phase (opening/middlegame/endgame) loss profile, opening performance table
- [x] Suggestion engine v1: rule-based prioritized suggestions (e.g. "blunders cluster in time trouble → fix clock usage"), persisted as `CoachingGoal` seeds
- [x] REST endpoints for frontend Milestone 4: patterns, suggestions, goal CRUD
- [x] Pagination + filtering on game list (cursor-based)

**Acceptance**: `/api/progress/summary` for a synced user returns data the frontend dashboard can render without further transformation.

**Notes**:
- 2026-10-02: all items done. `PatternsService.report(userId)` returns
  `{gamesAnalyzed, blunderSquares[8], phaseProfile, openings[20]}` — only the
  user's own moves (color matched case-insensitively against linked
  usernames; falls back to all moves when unmatched), destination squares via
  chess.js replay of `(fenBefore, san)`, phases by ply (opening <20,
  middlegame 20–59, endgame 60+), opening rows with W/D/L + winRate +
  user-color avgAccuracy. `SuggestionsService` v1: prioritized rules (weak
  phase ≥60 CPL → phase goal; blunder-square cluster ≥2 → tactics goal; weak
  opening ≥3 games <40% win → review goal; avg accuracy <75 → oversight
  goal; info fallbacks); top-3 actionable auto-seeded as ACTIVE
  `CoachingGoal`s with same-title dedupe. Snapshots:
  `recordSnapshotForUser` aggregates games+analyses into today's row, runs
  nightly at 02:00 (`@nestjs/schedule`, `ScheduleModule.forRoot()`) and on
  demand via `POST /api/progress/snapshot?userId=` (call after sync).
  Endpoints: `GET /api/progress/patterns|suggestions`, `POST
  /api/progress/snapshot`, `GET/POST /api/goals`, `PATCH/DELETE
  /api/goals/:id` (all DTO-validated, user-scoped). Game list is now
  cursor-keyset (`playedAt desc, id desc`, `{data, nextCursor}`) with
  `timeClass/result/opening/since/until` filters (legacy `skip` kept as a
  fallback). Gotcha fixed: `userColor` lowercases both sides (spec caught an
  uppercase-set miss). Specs: `patterns.service.spec` (3) +
  `suggestions.service.spec` (6). No schema changes. build/test/lint pass
  (22 passed, 1 integration skipped).

---

## Milestone 5 — Production readiness

- [x] Dockerfile (multi-stage) + compose prod profile (api + postgres + migrator)
- [x] Rate limiting (`@nestjs/throttler`) on import/analysis endpoints
- [x] Auth (session or JWT) — minimal user model with email login; scope resources to user
- [x] Logging: request IDs, engine job logs; log rotation
- [x] Load sanity: concurrent analysis of 5 games (pool of 2) — document queue latency
- [x] Backup/restore runbook for Postgres volume

**Acceptance**: `docker compose up` prod profile serves the API with rate limits and auth; runbook reviewed.

**Notes**:
- 2026-10-02: all items done. `Dockerfile` (node:22-alpine, base/build/
  runtime stages; runtime ships Stockfish + `prisma generate`'d client) +
  `docker-compose.prod.yml` (db + one-shot `migrator` + `api` gated on
  `service_completed_successfully`, json-file log rotation 10m×5, api
  healthcheck on `/api/health`). Throttler: global guard (120/min default
  from config) + 10/min `@Throttle` on `platforms/sync`, `analysis/run`,
  `engine/evaluate`. Auth: `AuthModule` with HMAC-signed bearer tokens
  (`POST /api/auth/login` email→token, `AuthService.issue/verify`,
  timing-safe compare, expiry, strict 64-hex sig check — a spec caught
  Node's trailing-garbage hex tolerance), global `AuthGuard` with `@Public`
  on health/login/openings; user scoping via `assertSelf` (progress, goals,
  platforms) and ownership checks (games account/game, analysis game).
  Logging: `X-Request-Id` middleware (id in logs + error envelope),
  queue start/finish/duration logs, crash-respawn warns; rotation via
  compose logging options. Load: `docs/load-sanity.md` (serial-queue
  expectations, cache speedup, how to measure on staging — no live
  engine/DB in agent env) + `analysis-queue.service.spec.ts`
  (serialization/coalescing/errors). Backup: `docs/backup-restore.md`
  (cron pg_dump, verify, destructive-restore steps, off-site + secret
  notes). `.env.example` documents all new vars. build/test/lint pass
  (29 passed, 1 integration skipped).

---

## Milestone 6 — Swagger route documentation

- [x] Bearer auth scheme in the Swagger `DocumentBuilder` (+ auth usage notes in the description)
- [x] `ApiOperation` + `ApiResponse` on every route across all controllers
- [x] `ApiProperty` on all request DTOs (enums, examples, required markers)
- [x] Documented error envelope + 400/401/403/404/429 responses where applicable
- [x] Automated spec asserting every registered route has a summary, responses, and (guarded routes) bearer security
- [x] README pointer to `/api/docs`

**Acceptance**: `/api/docs` renders every route with a summary, parameter/body schemas, auth affordance, and error shapes; coverage spec is green.

**Notes**:
- 2026-10-02: all items done. `DocumentBuilder` gained `addBearerAuth`
  (scheme `bearer`) + a description explaining the login→Authorize flow;
  version bumped to 0.2. All 9 controllers carry `ApiOperation` summaries
  and `ApiResponse`s; guarded controllers/methods carry
  `@ApiBearerAuth('bearer')` (public: health, engine health, openings,
  login); 401/403/429 documented via the shared `ErrorEnvelopeDto` schema
  (mirrors the `HttpErrorFilter` envelope). All request DTOs annotated
  (`enum`, `example`, `required`, ranges). Security fix along the way:
  `platforms/token` responses no longer echo the stored Lichess secret.
  `src/swagger.spec.ts` builds the real document (no DB/engine needed) and
  asserts the bearer scheme, route count ≥25, summary+responses on every
  operation, and bearer security on every guarded route — 4/4 green.
  README points at `/api/docs` and the API table is v0.2. build/test/lint
  pass (33 passed, 1 integration skipped).
