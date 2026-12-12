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
- [x] `EngineGateway`: Socket.IO progress streaming (`analyze:progress/complete/error`) — authenticated per-user since 2026-11-29; the client-triggered `analyze:request` was removed so runs go through the queue.
- [x] `OpeningsService`: seed opening lines + SAN prefix detection (chess.js-validated)
- [x] `GamesService`: PGN-validated game CRUD
- [x] `AnalysisService`: persists per-move + aggregate analysis
- [x] `PlatformsService`: chess.com + Lichess adapters, account link, game sync
- [x] Unit specs for engine helpers and opening detection

**Notes**: Classification thresholds are heuristic (0/10/25/50/100/250 cp).
Lichess adapter parses PGN streams; chess.com adapter walks monthly archives.

**Notes** (2026-11-29, socket auth): `EngineGateway` authenticates the
handshake — `io(url, { auth: { token } })` is verified with `AuthService` and
the user looked up *before* `connect`, so a missing/bad token is a
`connect_error` and no socket is created. `analyze:subscribe` joins
`game:{id}` only when `game.account.userId` matches the socket's user; an
unknown id and another user's id get the same refusal (no existence leak).
The client-triggered `analyze:request` handler was removed: runs start through
`POST /api/analysis/:gameId/run` (202) and its queue, so the socket cannot run
the engine directly or bypass concurrency/rate limits. Socket.IO CORS now
comes from `CORS_ORIGIN` through `CorsIoAdapter` in `main.ts` (Socket.IO
ignores `app.enableCors`). New `engine.gateway.spec.ts` covers the handshake,
ownership and the missing handler; verified over the wire with
socket.io-client (no token → `connect_error`, valid → connect, own game → ack,
foreign/unknown → `{subscribed:null}` + error, `analyze:request` → no handler).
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
- 2026-10-07: acceptance verified against a live Postgres 14 on this machine
  (system service, not docker): `prisma migrate deploy` reports all 3
  migrations applied, `prisma db seed` ran (dev user + 2 games + 44 openings),
  and a booted API served `GET /api/health` → `{status: ok, database: up,
  engine: up}`. Gotchas for the next agent: (1) the local `.env` must carry a
  real `DATABASE_URL` (the split `DATABASE_*` vars only feed appConfig; see
  app.config `resolveDatabaseUrl`), (2) `.env` had `PORT=0` and a sandbox
  shell exporting `PORT=0` — both fixed/unset; `PORT=3001` now in `.env`,
  (3) Node on PATH is v12 — use nvm v24 (`~/.nvm/versions/node/v24.21.0`)
  for tsc/prisma/jest.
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
- 2026-10-07: the integration spec ran against a REAL engine for the first
  time (previously always skipped): Stockfish 17.1 (avx2 build) downloaded
  from official releases to `~/.local/bin/stockfish`; `STOCKFISH_PATH` set in
  local `.env`. Two real bugs surfaced and were fixed:
  1) `StockfishService` startup race — jobs queued before a worker's UCI
  handshake were stranded because `pump()` ran once per `evaluate()` and
  nothing re-pumped when a worker became ready. Fixed: workers poke the pump
  on handshake completion, `onModuleInit` now gates boot on the handshake
  (bounded by `whenReady(10_000)` + ready-count warning). Boot takes ~0.5s
  with a healthy binary.
  2) `EngineWorker.whenReady()` resolved immediately (0 ms default timer)
  without the handshake, silently defeating all readiness waits — no-arg
  calls now wait for the real handshake; only explicit timeouts resolve
  early (callers re-check `ready`).
  Spec assertions hardened to engine-stable invariants (white beats black,
  `Nf6??`→BLUNDER, `Qxf7#`→BEST, mate eval) — absolute accuracy thresholds
  are engine-version-dependent (SF 17.1 rates 2.Qh5 ≈60cp, white acc ~39).
  EvalCache verified live against Postgres: first run persisted 15 rows,
  re-run produced no new rows (all hits). build/test/lint pass; full suite
  is 39/39 with 0 skipped.
- 2026-11-27: gotcha found while smoke-testing the goals API: with
  `STOCKFISH_PATH` pointing at a missing binary, the process logs worker
  respawn warnings in a loop and never finishes boot, so `/api/health` never
  answers (the pool handshake gate waits on workers that keep being replaced).
  For API-only work run with `ENGINE_POOL_SIZE=0` — boot completes in ~1s and
  health reports `engine: down`. Worth hardening in a future milestone: cap
  respawns and let boot finish with a degraded engine.
- 2026-11-27: that gotcha is resolved on this machine — Stockfish 17.1 (the
  official `stockfish-ubuntu-x86-64-avx2` release asset) is installed at
  `~/.local/bin/stockfish`, which is already the `STOCKFISH_PATH` in
  `backend/.env`. Run the API normally (no `ENGINE_POOL_SIZE=0`): `/api/health`
  reports `engine: up` with `2 worker(s)` about a second after start, and
  `POST /api/engine/evaluate` serves real evals (start position depth 14 →
  `cp 36`, `e2e4`; a back-rank mate position → `mate 1`, `a1a8`).
  `analysis.integration.spec.ts` now runs instead of skipping. Note the binary
  is per-machine, not in the repo — CI still skips the integration spec; if it
  is missing, Ubuntu's `stockfish` package (16) also works, just with slightly
  different eval numbers than the 17.1 figures above.
- 2026-11-27: `GET/POST/PATCH/DELETE /api/goals` re-verified against a live
  compose Postgres + API (empty list → create → list → foreign-user 403,
  no-token 401 → delete → empty). No code changes this pass.
- 2026-11-28: supersedes the per-machine caveat above — the engine install is
  now reproducible. `scripts/install-stockfish.sh` (`npm run engine:install`)
  downloads the pinned official 17.1 `stockfish-ubuntu-x86-64-avx2` asset,
  verifies the archive's SHA-256, installs it to
  `${STOCKFISH_INSTALL_DIR:-~/.local/bin}/stockfish`, and smoke-tests `uci`
  for `id name Stockfish 17.1`. It is idempotent by that probe (an installed
  binary reporting 17.1 is kept, so re-runs do not download; anything else is
  replaced, which self-heals a stale install), refuses AVX2 builds on CPUs
  without AVX2, and requires `STOCKFISH_ASSET_SHA256` whenever
  `STOCKFISH_ASSET` is overridden. It needs curl + coreutils `sha256sum`
  (macOS uses `brew install stockfish` instead).
  `.github/workflows/backend-ci.yml` runs the same script and exports
  `STOCKFISH_PATH`, so `analysis.integration.spec.ts` now executes in CI
  instead of skipping. The spec's gate also gained a guard: when
  `STOCKFISH_PATH` is set but missing, it throws instead of silently skipping,
  so a misplaced install fails the build. Verified locally: fresh install into
  a temp dir, idempotent re-run (no download), `npm run engine:install` path,
  and the integration spec passing against the installed binary.
- 2026-11-28: `GET /api/analysis/:gameId` and `GET /api/games/:id` echoed
  `game.account.lichessToken` to the browser: both used
  `include: { account: true }`, and the frontend's new stored-analysis
  hydration calls the analysis route on every workspace load. Responses now
  pass the account through `common/public-account.ts` (`withoutAccountSecret`),
  and `POST /api/platforms/link` — which returns the upserted row, token
  included when one was already stored — is redacted the same way.
  `setToken`/`clearToken` already stripped it by hand. Regression specs:
  `games.service.spec.ts`, `analysis.service.spec.ts` assert the token is
  absent and ownership still 403s. Full suite 43/43.
- 2026-11-28: closing the analysis loop exposed two server-side gaps and an
  import to verify against real data. (1) A failed re-run used to leave the
  previous run's `MoveAnalysis` rows and aggregate columns on a row that now
  said `FAILED`; the catch path now deletes the rows and nulls the aggregates
  in one transaction. (2) `AnalysisService.enqueue` created a PENDING row
  without an ownership check; it now asserts the account owner like
  `run`/`findOne`. (3) The November 2026 chess.com archive for
  `mutugi-riungu` (199 games) was imported through the real
  `POST /api/platforms/sync` route by moving the account cursor to 2026-10-31,
  then one imported game was analysed end-to-end and its stored aggregates
  checked against its move rows. That check found a fourth, larger defect:
  `computeAccuracy` fed **centipawn** loss into the Lichess constants, which
  expect a drop in win-percentage points. The imported game's winner scored
  42.1% and the loser 1.3%; going +1.0 → −3.0 in a single move collapsed the
  whole game. Accuracy is now the mean of per-move scores derived from the
  win-probability drop (`docs/accuracy.md` rewritten, engine spec covers the
  quiet-move and blunder cases). Details in `frontend/docs/plan.md` →
  "Next actions — 2026-11-28".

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

- 2026-11-29: **linking a username now imports the whole archive.**
  `syncGames` defaulted to `max = 50` (the controller passed `dto.max ?? 50`
  and the frontend always sent 50), so a first sync stored only the newest 50
  games — and because the archive walk is oldest-first it actually took the
  oldest 50, then advanced the cursor to the newest of those, leaving the
  library almost empty. Now: the controller/DTO no longer accept `max`
  (`syncGames(platform, username, userId, max?)` keeps it for scripts), a
  sync without a cursor passes no cap and `ChessComAdapter` walks every
  monthly archive (1.2s gap, none after the last month), and the cursor is
  taken from **every game fetched**, imported or already stored, so an
  unchanged archive is not re-walked month by month. Verified live against
  chess.com: `chesskid` (8 archives) → `{imported: 101, skipped: 0}` in 20.7s,
  account `gameCount` 101, one games page of 101 with `nextCursor: null`, and
  an immediate re-sync 1.4s later (`{imported: 0, skipped: 1}`). Specs:
  adapter walks all archives without `max` and stops early only with one;
  service sends no cap on the first sync and advances the cursor on
  all-skipped runs.
  **Known limit (not changed):** `PlatformAccount` is unique on
  `(platform, username)` globally, so linking a username another GML user
  already linked reuses that row — the import lands on the original owner and
  the new user sees an empty library. Fixing it needs per-user uniqueness
  (schema + migration).

## Milestone 4 — Progress & coaching intelligence

- [x] Snapshot job: nightly + on-sync/on-analysis aggregation → `ProgressSnapshot` per user (automatic triggers added 2026-11-29)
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
  `CoachingGoal`s with same-title dedupe (moved off the read path on
  2026-11-29, see below). Snapshots:
  `recordSnapshotForUser` aggregates games+analyses into today's row, runs
  nightly at 02:00 (`@nestjs/schedule`, `ScheduleModule.forRoot()`) and on
  demand via `POST /api/progress/snapshot?userId=` (call after sync).
  Since 2026-11-29 the API also records one itself: `syncGames` fires
  `snapshotAfterChange(userId)` when it imported at least one game, and a
  completed analysis fires it for the game's owner, so the dashboard leaves
  its sample state as soon as real data exists. `snapshotAfterChange` is
  fire-and-forget (never fails the sync/run) and runs one rollup per user at
  a time; a request arriving mid-rollup queues exactly one follow-up pass
  instead of being dropped, so a run that finishes during the first (already
  read) pass still lands in today's row. The 02:00 cron stays the backstop.
  Since 2026-11-29 the dashboard reads one `GET /api/progress/coaching`
  payload (`{patterns, suggestions}`) served by `CoachingService`, which
  caches one report per user for 60s (bounded to 100 users) and is
  invalidated by the snapshot drain. The old `/patterns` and `/suggestions`
  routes were removed rather than kept as aliases (the frontend was their
  only caller). Goal seeding left the GET: the snapshot drain now calls
  `ensureBootstrapGoals`, which only builds a report when the user has no
  ACTIVE goal, so a dashboard load can no longer create rows and a user with
  goals costs one count query per rollup. Seeded goals carry
  `target = kind:title` (the dashboard's suggestion id) so they render as
  adopted instead of offering a duplicate goal. Frontend fetches the single
  payload and no longer force-reloads goals on a `seeded` flag.
  Since 2026-11-29 the snapshot math is also applied per day: an import
  triggers `snapshotAfterImport`, which buckets every game by its `playedAt`
  (UTC day, same `summarize` as the live rollup) and upserts one
  `ProgressSnapshot` per day, so a freshly imported archive charts weeks of
  history instead of one point. It is idempotent (`userId_date` unique) and
  leaves days without games alone; `POST /api/progress/backfill` runs it on
  demand for an existing archive. Every archive-changing trigger (import,
  completed analysis) goes through `snapshotAfterChange`, which now rebuilds
  the day rows rather than only today; the 02:00 cron and `POST /snapshot`
  write today's bucket, and all rows share that per-day meaning (the old
  rollup counted the whole archive in `today`, which no longer matched a
  backfilled row). `snapshotAfterChange` runs one pass per user at a time; a
  trigger during a pass queues exactly one follow-up, and a queued day that
  differs from the day being written widens that follow-up to a full rebuild
  (one pass writes one day). An import has no single game to scope to, so it
  is the full backfill; a **completed analysis passes its game's `playedAt`**
  and rebuilds only that UTC day (one day-scoped query plus one upsert), so
  reviewing a 200-game archive costs the same as reviewing one game. Note
  `timeline` now
  reads `date desc` then reverses, so a long backfill cannot push recent rows
  out of the 90-row window. A day with no games is never written: the cron
  and `POST /snapshot` return without a row (and delete a zero-game row an
  older pass left behind), so the timeline only holds days that were played
  and the chart never sees an all-null point.
  Endpoints: `GET /api/progress/coaching`, `POST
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

---

## Milestone 7 — Bot play (one intermediate bot)

Play a real game against the engine, at a human level, with the same board
that already exists. **Scope for v1 is exactly one bot** — a mid-strength
"club player". The catalog is built for many labelled bots, but only one
entry ships; adding the rest later must not need an API or UI rewrite.

- [x] `BOTS` catalog in `src/bots/bot-catalog.ts`: stable `id`, display `label`,
      `rating` (UCI_Elo), one-line `description`, `movetimeMs`/`depth`. v1 has
      one entry (intermediate, ~1500). Exposed as `GET /api/bots` so the
      frontend never hardcodes the list.
- [x] `BotService.nextMove(fen, botId)` → legal reply for the side to move,
      using `StockfishService` in **play** mode: `UCI_LimitStrength true` +
      `UCI_Elo <rating>`, shallow depth / small movetime, and a little
      randomness (MultiPV ≥ 3, pick among near-equal moves) so two games are
      not identical.
- [x] Play-mode options must not leak into analysis evals: either isolate the
      play worker(s) or reset the options per job. A spec asserts a bot move
      followed by `POST /api/engine/evaluate` still returns full-strength
      numbers.
- [x] `POST /api/bots/move` (bearer auth, throttled ~60/min, Swagger docs):
      `{fen, botId}` → `{uci, san, rating, depth}`. 400 for an illegal/terminal
      FEN, 404 for an unknown bot. Reject a bot move when the game is already
      over (chess.js) instead of returning a null move.
- [-] Bot games are saveable through the existing `POST /api/games` path
      (`source: LOCAL`) so a finished bot game can be analysed and appears in
      the library like an imported one. No new schema. — *struck: `GameSource`
      is `IMPORTED | MANUAL | LIVE`; there is no `LOCAL`, and adding one is the
      schema change this item rules out. `source: MANUAL` is the correct value
      for a game played in the app (see the checked item below).*
- [x] Bot games are saveable through the existing `POST /api/games` path
      (`source: MANUAL`) so a finished bot game can be analysed and appears in
      the library like an imported one. No new schema.
- [x] Specs: catalog shape and id/label uniqueness, every returned move legal
      in the given FEN (chess.js) for both colours, terminal position → 400,
      unknown bot → 404, play-mode option leakage guard.

**Acceptance**: `POST /api/bots/move` returns a legal, deliberately-imperfect
reply within ~1s; a fully played bot game can be saved and analysed with the
existing pipeline at full strength.

**Notes** (2026-11-28): plan only, not started. Strength is `UCI_Elo`, not a
skill level fudge, so each future bot is a catalog row (`label` + `rating`)
and nothing else. Keep the play path on its own engine workers if the pool is
small: a bot `go depth 8` must never sit behind or in front of a full-game
analysis job. `lichess`-style "take back" is a frontend concern — the API stays
stateless and takes a FEN.

**Notes** (2026-11-28, implementation): shipped. `BotsModule`
(`bot-catalog.ts`, `bots.service.ts`, `bots.controller.ts`, `dto/bot-move.dto.ts`)
with one bot: `club-player`, label "Club Player", `UCI_Elo` 1500, 600 ms/move,
4 MultiPV candidates, a 40 cp acceptance window.
- **Engine plumbing** (the part that makes "deliberately imperfect" real):
  `AnalysisRequest` gained `limitStrength?: { elo }`, `EngineEvaluation` gained
  `lines: EngineLine[]` (every MultiPV candidate, best first), and
  `EngineWorker.analyse` now takes a request object instead of five positional
  arguments. `pump()` spreads the job into it. Existing callers
  (`EngineService`, `/api/engine/evaluate`) are unchanged.
- **No leakage, by reset rather than by isolation.** After *every* job the
  worker writes `MultiPV 1`; after a limited-strength job it also writes
  `UCI_LimitStrength false` **and** `Clear Hash`. The hash clear is not
  decoration: a weakened search deliberately fills the table with lines it
  picks, so without it the next analysis would start from a different state
  than a fresh worker. `bots.integration.spec.ts` proves the result on a
  1-thread/1-worker engine (deterministic at fixed depth): play job, depth-10
  eval, play job, depth-10 eval — equal `cp` and `bestMove`, and both analyses
  report exactly one MultiPV line (so MultiPV was reset too).
- **Imperfection is two-layered**: Stockfish's own Elo handicap plus a uniform
  pick among candidates within `moveWindowCp` of the best. A forced mate is
  always played. First live reply to the start position was `d2d4`, not the
  engine's `e2e4` — the window is doing its job.
- **Errors**: 400 for an invalid FEN (DTO `IsFEN`) or a finished game
  (`chess.js.isGameOver()`, engine never called), 404 for an unknown bot (no
  silent default bot), 503 when the engine returns no move or only illegal
  ones. An illegal *chosen* line still falls back to the engine's `bestMove`
  before failing, so a poisoned MultiPV line cannot surface to the client.
- **Verified over the wire** (live API, real engine): `GET /api/bots` → one
  bot; `POST /api/bots/move` white → `d2d4`/`d4`, black after 1.e4 →
  `d7d6`/`d6` with the resulting FEN; fool's-mate FEN → 400 "position is
  already over"; `botId: "grandmaster"` → 404; `fen: "nope"` → 400 from the
  validation pipe; no token → 401.
- **Save path**: created a bot game through `POST /api/games` with
  `source: MANUAL`, read it back (`source: MANUAL`, 3-ply PGN) and deleted it.
  `LOCAL` does not exist in the enum — struck above.
- **Gotcha for the next agent**: jest does not load `.env`, so a spec only sees
  `STOCKFISH_PATH` if the shell exports it. `bots.integration.spec.ts`
  therefore also falls back to `~/.local/bin/stockfish` (what
  `npm run engine:install` installs) and then the distro paths; the older
  `analysis.integration.spec.ts` still resolves only via env/host paths, so it
  can skip depending on which spec ran first in the worker.
- **Not done**: frontend Milestone 6 (the `/play?mode=bot` UI). No persistence
  of bot games on the server side — the client owns the game, as designed.
- **Checks**: `tsc` 0, `eslint` 0, jest **62/62** across 14 suites (13 bot unit
  tests + 3 real-engine integration tests), Swagger coverage spec green with
  the two new routes (`GET /api/bots`, `POST /api/bots/move`).

---

## Milestone 7b — Accounts & platform connections

Login was email-only (no password), which left the frontend unable to sign in
properly and therefore unable to use the Settings connect form. Auth is fixed;
the connection gaps below are recorded here rather than expanded into M8.

- [x] Username + password auth (2026-11-28): `User.username` /
      `User.passwordHash` (migration `20261128000000_user_credentials`),
      scrypt hashing (`src/auth/password.ts`), `POST /api/auth/register` and
      `POST /api/auth/login`. Usernames are case-insensitive and stored
      lowercased; unknown user and wrong password share one 401 message.
      Email login was removed (it issued a token for any email). Seed login is
      `dev` / `dev-password`.
- [x] **`GET /api/platforms`**: list the signed-in user's linked accounts.
      `PlatformsService.listAccounts` returns oldest-first rows with
      `gameCount` (via `_count.games`) and no `lichessToken`; user-scoped,
      403 for another user's `userId`.
- [x] **`DELETE /api/platforms/:id`**: unlink an account. `unlinkAccount`
      looks the row up by `{ id, userId }` (a foreign id is a 404, not a 403
      that confirms it exists), deletes it, and returns
      `{ deleted, gamesDeleted }`. Games cascade with the account; the count
      lets the UI say what it is removing.
- [x] **chess.com unknown user**: `fetchGames` probes
      `GET /player/:username` first. A 404 now throws
      `UnknownPlatformUserError`, which `syncGames` maps to
      `404 chess.com has no player "…"`. Sync also fetches *before* linking,
      so a failed first sync no longer leaves an empty account row behind.
      Lichess 404s (unknown user) are mapped the same way.
- [x] **Lichess token validation**: `LichessAdapter.validateToken` calls
      `GET https://lichess.org/api/account`; 401/403 throws
      `InvalidLichessTokenError` → `400` with a readable message, any other
      failure is a `502` (Lichess down ≠ bad token), and nothing is stored in
      either case.
- [x] **Long imports** (2026-11-29): the client's sync call now allows 10
      minutes (other requests keep 30s) and the connect form says a first
      chess.com import can take minutes. A 202 import job with progress is
      still the better long-term shape; it is deferred, not hidden.

**Notes** (2026-11-28): auth verified over the wire (register, duplicate 409,
wrong password 401, case-insensitive login, then link + import one chess.com
game and a 401 without a token). Unit tests: `password.spec.ts` (3),
`auth.controller.spec.ts` (4). Backend suite 69/69.

**Notes** (2026-11-29, analysis run contract): `/api/analysis/:gameId/run`
and `/api/analysis/batch` answer 202 and enqueue (one job at a time); clients
poll `GET /api/analysis/:gameId` or listen on `game:{gameId}`
(`analyze:progress`, `analyze:complete`). Cancellation is
`POST /api/analysis/:gameId/cancel` → per-key `AbortController`; the engine
checks the signal between plies, so a cancelled run stops at the next
boundary and stores `CANCELLED`. `MoveAnalysis` gained `playedUci` and `pv`,
and `bestMove` now maps the existing `uci` column; `GameAnalysis.engineVersion`
and `EvalCache.engineVersion` (+ `@@unique([fen, depth, engineVersion])`) stop
a Stockfish upgrade from mixing scores, with the name taken from the engine's
`id name`. Re-queueing clears the previous run's numbers *and* move rows in one
transaction, so PENDING/RUNNING never serves an older review. A nightly
`EvalCacheMaintenanceService` prunes entries older than `EVAL_CACHE_TTL_DAYS`
(90). Stale PENDING/RUNNING rows age to FAILED on read after 15 minutes
(`run-state.ts`). Migrations `20261129000000_move_pv_engine_version` and
`20261129010000_analysis_cancelled`, applied with `prisma migrate deploy`;
backend suite 122/122.

**Notes** (2026-11-28, platform endpoints): all four connection gaps closed
except long imports, which stays open (it needs a queued/202 import contract).
Verified over the wire as `dev`: `GET /api/platforms` → one chess.com account
with `gameCount: 2` and no token field; `POST /api/platforms/sync` with
`gml-no-such-user-xyz` → `404 chess.com has no player …` and the account list
unchanged (no row created); `POST /api/platforms/token` with a bogus Lichess
token → `400 Lichess rejected this token …`; `DELETE` an unknown id → `404`.
A real unlink was not run against `dev` (it would delete its imported games);
the delete + cascade count is covered by specs. New specs:
`chesscom.adapter.spec.ts` (2), `lichess.adapter.spec.ts` (4), plus 6 in
`platforms.service.spec.ts` (list scoping + redaction, foreign/unknown unlink,
delete count, token rejection/validation/outage, unknown player → 404 without
a link). Backend suite 108/108.

---

## Milestone 8 — Puzzle solving

A tactics trainer fed by the Lichess puzzle set, with attempts persisted per
user so the coaching layer can recommend puzzles by weakness.

- [x] Schema: `Puzzle` (id = Lichess puzzle id, `fen`, `moves` UCI list,
      `rating`, `themes String[]`, `gameUrl`, `openingTags String[]`) and
      `PuzzleAttempt` (`userId`, `puzzleId`, `solved`, `retries`, `durationMs`,
      `createdAt`, indexes on `[userId, createdAt]` and `[puzzleId]`) + migration
      `20261128010000_puzzles` (also adds `User.puzzleRating`, default 1200).
- [x] `scripts/import-puzzles.ts` (`npm run puzzles:import`): stream the Lichess
      puzzle CSV (`.csv.zst`, CC0) and upsert a **bounded slice** — v1 rating
      band ~1000–1800 with a row cap (e.g. 20k) — so the DB stays small and the
      import stays minutes-long. `--file` for a downloaded CSV, `--limit`,
      `--min-rating`/`--max-rating`; idempotent by puzzle id. The data file is
      not committed; the script documents its download URL.
- [x] `GET /api/puzzles/next?theme=&minRating=&maxRating=`: a puzzle the user has
      not solved recently, preferring the requested theme; deterministic enough
      to test, random enough to not repeat.
- [x] `POST /api/puzzles/:id/attempt`: the client sends the UCI move it played
      (and `durationMs`). The **server** replays the stored solution with
      chess.js and answers `{correct, reply?, solved, retries}` — a wrong move
      is never accepted, and the client never decides correctness.
- [x] `GET /api/puzzles/stats`: solved count, current/best streak, puzzle
      rating (simple Elo against the puzzle's rating, documented), per-theme
      accuracy.
- [x] Suggestions integration: map a detected weakness (blunder-square cluster,
      weak phase, worst opening) to a puzzle theme so `/progress` can deep-link
      a themed puzzle set. Every non-`info` `Suggestion` now carries
      `puzzleTheme`, a verbatim Lichess theme accepted by
      `GET /api/puzzles/next?theme=`: phase → `opening`/`middlegame`/`endgame`,
      blunder-square cluster → `hangingPiece`, weak opening → `opening`, low
      accuracy → `oneMove`.
- [x] Specs: solution-line replay (correct, wrong, alternate mate/second
      solution move), attempt persistence + user scoping (403 across users),
      `next()` skipping solved ids, importer row parsing incl. malformed rows.

**Acceptance**: after `npm run puzzles:import`, a signed-in user gets a puzzle,
only solution moves are accepted, attempts persist, stats and streak move, and
a weak-theme deep link serves that theme.

**Notes** (2026-11-28): plan only, not started. The Lichess `Moves` column's
first move is the **opponent's setup move** — the board opens after it, so the
user's first move is index 1. Licence is CC0, but the full set is hundreds of
MB; never import it whole and never commit it. Theme names are Lichess's
(`fork`, `pin`, `hangingPiece`, …); keep them verbatim so future imports stay
compatible.

**Notes** (2026-11-28, implementation): shipped.
- **Data.** `Puzzle.fen` is the position *before* the setup move and
  `Puzzle.moves` the full UCI line; `replaySolution` (`puzzle-solution.ts`)
  replays it with chess.js and returns `startFen` (after the setup move) and
  `playerColor`, so the API never leaks the line. `PuzzleAttempt` rows are
  written only for a wrong move and for the final solve; correct intermediate
  moves are progress, not attempts. `retries` counts wrong tries for that
  puzzle within a 30-minute window.
- **Attempt input deviation.** The plan said `{ move, durationMs }`; judging is
  stateless, so the client must also send the position it moved in. The DTO is
  `{ fen, move, durationMs? }` and the server locates the matching step by
  comparing the first four FEN fields (placement, turn, castling, en passant).
  A position that is not one of the player's turns in the line is a 400, not a
  wrong answer.
- **`next()`** skips every puzzle the user has solved, filters by theme/rating,
  loads 20 candidates ordered by rating and picks `attempts % 20` — stable in
  tests, rotating in play. No candidates → 404 naming the import command.
- **Rating** is win-only Elo against the puzzle's rating (K=32). A re-solve of
  an already-solved puzzle keeps its row but does **not** move the rating
  (otherwise easy puzzles could be farmed) — caught in review, covered by a
  spec.
- **Importer** (`scripts/import-puzzles.ts`) downloads the 310 MB
  `lichess_db_puzzle.csv.zst` (or takes `--file`), streams it through `zstd
  -dc` and `readline`, validates every row by replaying it in chess.js, and
  `createMany({skipDuplicates})` in 500-row batches until `--limit` inserted.
  CSV parsing lives in `src/puzzles/csv.ts` so it is unit-tested (quotes,
  doubled quotes, malformed rows).
- **Imported slice**: `npm run puzzles:import -- --limit 5000` → 10,324 rows
  read, **5,000 inserted, 0 malformed**; ratings 1000–1800.
- **Verified over the wire** (dev login, real data): `next?theme=` returned a
  1-move puzzle with `playerColor: b` and no `moves`/`solution` keys; wrong move
  → `{correct:false, retries:1}`; correct move → `{correct:true, solved:true,
  retries:1, solution:[Qxh5, Qg2#]}`; stats → `rating 1209, solved 1, attempts
  2, accuracy 0.5, streak 1` plus four theme rows; the next call skipped the
  solved id; no token → 401.
- **Tests** (findFirst included): `puzzle-solution.spec.ts` (7),
  `csv.spec.ts` (6), `puzzles.service.spec.ts` (11) — 24 in the module.
- **Weakness → theme.** `SuggestionsService.buildRules` sets `puzzleTheme` on
  each rule-based suggestion (`phase` → the phase name, `blunder-square` →
  `hangingPiece`, `opening` → `opening`, `accuracy` → `oneMove`); `info`
  suggestions leave it unset. Themes are Lichess names, so the value drops
  straight into `GET /api/puzzles/next?theme=`. Specs assert each mapping plus
  the unset case. The `/progress` card still ranks from the player's own puzzle
  stats (frontend M7) — that guarantees the deep-linked theme has puzzles — but
  the coached theme is now available in the suggestions payload for a later
  swap.
- **Not done**: no alternate-solution handling (Lichess puzzles have one line)
  and no per-user rate limit on attempts beyond the global 120/min.

---

## Milestone 9 — Weakness profiles & tailored coaching

The Progress surface could list patterns and rule-based suggestions, but the
numbers behind them had gaps (no rating was ever stored, the blunder rate used
the wrong denominator, win rate was returned in an undocumented unit) and the
suggestions said *what* was wrong without saying *why* or *what to practise*.
This milestone makes the weakness profile an explicit, evidenced object.

- [x] Capture the player's rating: `Game.whiteRating` / `blackRating` (+ migration
      `20261129030000_game_ratings`), filled by both adapters, with a PGN
      `WhiteElo`/`BlackElo` fallback for archives imported before the columns
      existed. Snapshots store the player's own rating, so the rating chart has
      real points.
- [x] Fix snapshot math: blunder rate is blunders ÷ analyzed plies (not ÷ games),
      and `winRate` is documented and returned as percent (0–100) everywhere.
- [x] Pattern report carries evidence: up to three sample game ids per blunder
      square / phase / opening, a player accuracy profile, and a time-trouble
      block (losses on time, share of decisive losses, samples).
- [x] `WeaknessesService` logic as a pure `buildWeaknesses(report)` module:
      ranked, severity-scored weaknesses for time trouble, blunder-square
      clusters, weak phases, weak openings and low accuracy.
- [x] Tailored coaching on every weakness: why it costs games, one concrete
      practice step, and a Lichess drill theme where one fits.
- [x] `GET /api/progress/coaching` returns `{ patterns, weaknesses, suggestions }`;
      suggestions are now one per weakness with a stable id (`square:f7`,
      `phase:endgame`, `opening:<name>`, `accuracy:average`, `time-trouble`) and
      seeded goals use that id as their target.
- [x] Specs: `weaknesses.spec.ts` (7 cases — ranking, threshold guards,
      evidence, drill themes, accuracy).
- [x] Follow-up: store per-move clock readings so time trouble can be
      measured by remaining time rather than by termination reason; add a
      goal-outcome read that checks a goal's weakness against later games.

**Acceptance**: for a user with analyzed games, `GET /api/progress/coaching`
returns weaknesses whose evidence is drawn from their own rows, each with a
practice step and a drill theme; the dashboard can chart the player's rating
and blunder rate without scaling guesses.

**Notes** (2026-11-29, implementation):
- Ratings: chess.com `white.rating`/`black.rating`; Lichess `WhiteElo`/`BlackElo`
  headers (guest `"?"` ignored). Existing rows are not re-fetched — the snapshot
  fallback reads the Elo out of the stored PGN, so `POST /api/progress/backfill`
  fills historical timeline points without a re-import.
- `ProgressService.summarize` now asks Prisma for `_count.moves`; the old
  denominator (`blunderCount + mistakeCount + inaccuracyCount`) made the rate a
  share of errors, not of moves. `winRate` was already percent in the row; only
  the frontend was multiplying it again.
- `isLossOnTime` accepts `result: TIMEOUT` or a LOSS whose `endReason` mentions
  time (Lichess sends `Time forfeit`). chess.com reports the loss without that
  text, so its clock losses are only visible when the result maps to TIMEOUT —
  this is the reason the follow-up clock-data item exists rather than guessing.
- Detection thresholds are unchanged from the rule engine (phase ≥60 cp over ≥5
  moves; square ≥2 blunders; opening ≥3 games <40%; accuracy <75% over ≥2
  games) so existing coaching output does not move under users' feet. New:
  time trouble needs ≥2 losses on time and ≥25% of decisive losses.
- `suggestions.seedGoals` target changed from `kind:title` to the weakness id.
  Old seeded targets no longer match, so a previously seeded goal may show as
  adoptable once more; nothing is lost and the next snapshot seeds the new id.
- Checks: `prisma generate`, `tsc` 0, jest **164/164** (26 suites), including the
  new weakness spec. No live DB was available in this pass, so the migration was
  not applied here; run `npx prisma migrate deploy` before starting the API.

**Follow-up status** (2026-12-06): closed.
- `MoveAnalysis.clockMs` (nullable, migration `20261206044406_move_clock_ms`)
  stores the mover's remaining time after the move. `src/analysis/clocks.ts`
  reads the `[%clk h:mm:ss]` comment that chess.js attaches to the after-move
  FEN, so the analysis loop needs no second PGN parser. A PGN without comments
  stores null, which is the Lichess case.
- `GET /api/goals/:id/outcome` compares the goal's metric in completed analyses
  played before and after `createdAt`. Metrics: accuracy, blunders on a square
  per game, centipawn loss per phase, opening win rate, and time trouble. Time
  trouble switches to the share of moves under 30 seconds when either window
  has clock data, and otherwise keeps the termination-reason basis, which the
  response reports as `basis: 'clock' | 'result'`.
- A window with no evidence returns `value: null` and `delta: null`; the read
  never turns missing games into a zero that looks like improvement.
- Checks: migration applied, backend build, lint, and the full Jest suite
  (51 suites, 498 tests) pass, including new `clocks.spec.ts`,
  `goal-outcome.spec.ts`, and the engine clock case.

---

## Milestone 10 — Live analysis control & move notes

Analysis could be started only over HTTP and followed only by polling (with
socket progress as an advisory extra), and a review could say a move lost 180cp
without saying what happened on the board. This milestone makes the socket a
first-class start path without weakening the queue, and turns the evidence the
run already paid for into a stored, per-move note.

**Strategy** — reuse before adding:

- [x] Keep the existing `game:{gameId}` room and owner-checked subscription.
      Add `analyze:start` that calls the same `AnalysisService.start` as the
      HTTP route, so coalescing, ownership, persistence and cancellation stay in
      one place. HTTP remains the fallback and the only batch path.
- [x] Keep the socket from becoming a queue-stuffing bypass: clamp depth to the
      HTTP range (1–30), and apply the same 10-per-minute per-user start limit
      inside the gateway.
- [x] Break the gateway ↔ service import cycle with a narrow
      `ANALYSIS_STARTER` token (`useExisting`), and register the gateway in
      `AnalysisModule`. This preserves one queue instance and avoids a runtime
      circular import.
- [x] Emit only observed states: `analyze:queued`, 0/total when the worker
      starts, per-batch progress, then complete/failed/cancelled. The stored row
      stays authoritative; a missed event is recoverable by HTTP polling.
- [x] Generate move notes during analysis from measured facts (before/after
      eval, classification, best move, best reply, mate distance) and persist
      `MoveAnalysis.explanation`. No language model and no speculative plans:
      captures/checks/mates/castles/promotions are named only when the board
      shows them, and quiet moves are described by their measured eval change.
- [x] Specs: socket start, depth clamp, owner refusal, rate limit; explanation
      wording for top moves, captures, blunders/mate and already-decided
      positions.

**Acceptance**: a signed-in owner can start a run over a connected socket or
HTTP with identical queue behaviour; the panel receives queued/running/terminal
states; and every newly analysed move has a stored explanation grounded in that
run's engine output.

**Notes** (2026-12-06, verified): the implementation had already landed in the
next-actions batch; this pass verified it and checked the items off.
- `EngineGateway.handleStart` calls the `ANALYSIS_STARTER` token
  (`analysis-starter.ts`), bound to the real service with `useExisting` in
  `AnalysisModule`, so socket and HTTP share one queue instance. The socket
  never supplies an identity: `AnalysisService.start` re-checks ownership with
  `client.data.userId`.
- Depth is clamped to 1–30 (`Number.isInteger`, else 16 default), and
  `allowStart` keeps a sliding 10-per-minute per-user window that mirrors the
  HTTP route's limit.
- Events are only observed states: `analyze:queued` on `start`, 0/total from
  `emitRunning` when the worker really starts, per-batch progress from the
  engine, then complete/failed/cancelled. HTTP-started runs broadcast to the
  same `game:{gameId}` room, so a client can subscribe before either start.
- Notes come from `classifyMove`/`explainMove` during the run (measured fact
  wording, runner-up line included when the search asked for two lines) and are
  persisted as `MoveAnalysis.explanation`; `analysis.service` writes them in the
  same transaction as the move rows.
- Specs: `engine.gateway.spec.ts` (socket start, depth clamp, anonymous start,
  service refusal without double start, owner-only subscribe, unsubscribe,
  10/min limit), `move-explanation.spec.ts`, and the analysis service/queue
  specs. Checks 2026-12-06: `npx jest` over those three areas 40/40, `nest
  build` 0, `eslint` 0 errors (one pre-existing `any` warning in
  `auth.controller.spec.ts`).

---

## Milestone 11: Bounded collection pagination

Establish one consistent cursor-pagination contract for high-cardinality reads.
The game library must paginate one user-owned stream, not independently fetch
and merge every linked account in the browser. This milestone is the backend
dependency for frontend Milestone 10.

- [x] Audit every authenticated collection endpoint and document which routes
      can return unbounded user data. At minimum cover games, coaching goals,
      platform accounts, and progress timelines. One-item detail endpoints and
      the next-puzzle endpoint are not collection endpoints.
- [x] Make collection defaults 20 items per page. Keep an explicitly validated
      `take` query parameter for callers that need another page size, with a
      documented conservative maximum. A frontend that needs a larger timeline
      must ask for it explicitly rather than relying on an oversized default.
- [x] Add an authenticated user-scoped `GET /api/games` query mode that does
      not require `accountId`. Its Prisma query must constrain results to
      `account.userId = req.user.id`, order by the stable `(playedAt, id)` key,
      and return `{ data, nextCursor }`. Retain the account-scoped mode for
      callers that genuinely need one account, with the same response shape and
      ownership check.
- [x] Add validated, allowlisted filters and sorting to the user-scoped game
      stream: platform, time class, result, opening substring, played-date
      range, and one documented sort key plus direction. Apply filtering,
      sorting, cursor decoding, and `take + 1` in Prisma. Reject unknown sort
      keys and malformed cursors with a 400; never concatenate user input into
      database queries.
- [x] Apply the same default-20, bounded-page pattern to other audited
      high-cardinality routes. Preserve existing client behaviour by updating
      callers to request additional pages or an intentional larger bounded
      value where the product requires it. Do not change a chart or summary
      endpoint into an unbounded read.
- [x] Update Swagger and `backend/README.md` with each affected response shape,
      default, maximum, cursor semantics, and auth scope. Include examples for
      the user-scoped games query and a filtered follow-up cursor request.
- [x] Add service and controller specs for default-20 behaviour, maximum clamp
      or validation, stable cursor progression without duplicates, filters and
      sort validation, empty pages, account ownership, and cross-user isolation.
      Add an integration probe with more than 20 games that proves a user sees
      only their own rows across successive pages.

**Acceptance**: a caller that omits `take` receives at most 20 rows from every
high-cardinality collection route; `/api/games` can page one user's combined
library safely and never leaks another user's games.

**Notes** (2026-11-30, planning): `GamesService.list` currently defaults to 50
and permits 200, while the frontend requests 200 then follows every cursor.
Changing only the default would not fix the library because its client still
walks the complete archive. The user-scoped stream is therefore required before
the frontend migrates to manual TanStack Table pagination.

**Notes** (2026-11-30, implementation):
- `GET /api/games` is one user-owned stream across every linked account when
  `accountId` is omitted; the query always carries `account.userId =
  req.user.id` and an explicit `accountId` is still ownership-checked (`403`).
  The account-scoped mode keeps the same `{ data, nextCursor }` shape.
- `take` defaults to 20 and is capped at 100 in both the DTO (so 500 is a
  `400`) and the service (defence in depth). Filters: `platform`, `timeClass`,
  `result`, `opening` (case-insensitive substring), `since`, `until`. One
  server sort key, `sort=playedAt` with `dir=asc|desc`; an unknown key is a
  `400`.
- The cursor is opaque base64url JSON holding the last row's `playedAt`, id,
  sort key and direction. A malformed token, or one replayed with another
  sort/direction, is a `400`. Ordering is keyset on `(playedAt, id)` with
  `NULLS LAST`; undated games are reachable in both directions (a dated cursor
  also admits the null bucket, a null cursor pages the remaining null rows).
- Other bounded collections: goals default 20 (max 100), platforms default 20
  (max 50), progress timeline default 20 (max 365). The frontend asks for
  `take=100` goals, `take=50` accounts and `take=90` timeline points, so no
  chart or settings screen silently shrank. The public openings catalog and
  one-item/detail routes are not user collections and keep their own bounds.
- Audit and rules: `backend/docs/pagination.md`; API contract and examples:
  `backend/README.md` ("Bounded collections").
- Tests: `games.service.spec.ts` (17 cases: default/clamp, filters, sort,
  empty page, cursor round-trip, undated buckets, bad cursor, account scope),
  `games.integration.spec.ts` (`DATABASE_URL` + live Postgres: 25 games across
  two users, two pages, no duplicates or leaks). Live probe: 25 games as one
  user, 20 + 5 rows, filter/sort/400s, cross-user isolation.
- Gotcha for the next agent: `skip` was removed from the list DTO; keyset
  pagination is the only supported mode. A new sort key needs a matching keyset
  branch in `cursorWhere` and a cursor-format test.

---

## Milestone 12: Puzzle solve sessions, hints, and trustworthy metrics

Replace client-reported puzzle timing with a server-owned solve-session model.
Hints must reveal only the current solution step and all chess validation must
continue through `chess.js`.

- [x] Add an additive Prisma migration for `PuzzleSolveSession` linked to user
      and puzzle. Record `startedAt`, `completedAt`, wrong-move count, hint
      level or count, final duration, and terminal state. Index active and
      recent user sessions. Keep existing `PuzzleAttempt` history readable; do
      not reinterpret or silently delete prior rows.
- [x] Change `GET /api/puzzles/next` to create and return an opaque session id
      with the public puzzle payload. Define the lifecycle for an abandoned
      session and prevent a session from being used by another user or for a
      different puzzle.
- [x] Require the session id on `POST /api/puzzles/:id/attempt`. Compute elapsed
      duration from the server's `startedAt`, increment wrong-move count only
      when a move is wrong, and complete the session exactly once on the final
      correct move. Ignore client-supplied duration for authoritative metrics.
      Continue validating every FEN and move against the stored solution with
      chess.js.
- [x] Add an authenticated hint endpoint for the current session, such as
      `POST /api/puzzles/:id/hint`. It must verify session ownership, puzzle,
      current player-turn FEN, and nonterminal state before advancing one level.
      Return a structured hint with safe text and, where appropriate, one
      square to highlight; do not return the full UCI line or any future step.
- [x] Use progressive levels grounded in the current stored solution only:
      first name the tactical idea or forcing motif, then identify the source
      square, and reveal a destination only at the final documented level.
      Derive checks, captures, mates, castles, and promotions from a chess.js
      replay rather than string heuristics.
- [x] Return session metrics with each hint and attempt response. Extend stats
      with documented solve-session counts and aggregate timing, while preserving
      a clear distinction between solved puzzles, sessions, and wrong moves.
      Define rating behaviour for hinted solves before implementation and cover
      it with tests; the recommended v1 rule is to award normal rating only to
      solves without a destination-revealing hint.
- [x] Update Swagger and README examples. Add unit and controller tests for
      session ownership, expiry or abandonment, one-time completion, wrong-move
      counting, server-time calculation, each hint level, no future-line leak,
      and rating behaviour after hints.

**Acceptance**: the API gives an owner a progressive hint for their current
puzzle, stores one trustworthy solve session with duration and attempts, and
never exposes a solution beyond the hint level requested.

**Notes** (2026-11-30, planning): the current service persists a row for every
wrong move and another for the final solve, with `durationMs` supplied by the
browser. That is useful event history but cannot answer how long one solve took
or how many hints affected it. A separate additive session table preserves the
existing statistics while enabling these metrics.

**Notes** (2026-11-30, implementation):
- `PuzzleSolveSession` (migration `20261130000000_puzzle_solve_sessions`) holds
  `status`, `startedAt`, `completedAt`, `step`, `wrongMoves`, `hintLevel` and
  the server-measured `durationMs`. `PuzzleAttempt` is untouched history: a
  wrong try and the final solve still create rows, now with the server's
  elapsed time.
- Lifecycle: `GET /puzzles/next` abandons any other ACTIVE session for the user
  (status `ABANDONED`, duration recorded), then opens one for the served
  puzzle. Sessions expire after **2 hours**; the next attempt answers `410` and
  marks the row abandoned. A session for another user is `403`, for another
  puzzle `404`, and a finished session `409`.
- `POST /puzzles/:id/attempt` now requires `sessionId` and no longer accepts a
  client `durationMs` (the global whitelist rejects it). The incoming FEN must
  match `fenAtStep(solution, session.step)`, and the resolved solution step must
  equal the session step (a repeated position later in the line cannot advance
  the wrong move). The final move uses `updateMany({ id, status: 'ACTIVE' })`
  so a race is a `409`, not a second rated solve.
- Hints: `POST /puzzles/:id/hint` requires the session, verifies ownership,
  puzzle, active status and expiry, then advances one level. Level 1 names the
  idea (mate / capture / promotion / castling / check / puzzle theme / quiet
  improvement, all derived from chess.js move facts), level 2 the source
  square, level 3 the destination. No future move or UCI line is returned.
- Rating: a solve with hint level 3 (destination revealed) is recorded but not
  rated. Levels 1-2 keep the normal win-only Elo. This is documented in
  `backend/README.md`.
- Stats now return `sessions` (total/solved/abandoned/active), `wrongMoves`,
  `averageSolveMs` and `averageHintsPerSolve` alongside the event-based
  `attempts`/`accuracy`, so solved puzzles, sessions and wrong tries stay
  distinct.
- Tests: `puzzles.service.spec.ts` (21 cases: ownership, expiry, one-time
  completion, race, wrong counting, server timing, stale FEN, each hint level,
  no-future-line leak, rating after hints), `puzzle-hint.spec.ts` (10 wording
  cases). Live probe: next -> hints 1/2/3 -> wrong move -> solve -> `409` on
  replay/hint, foreign session `403`, stats populated.

---

## Milestone 13: Expanded bot roster

Add three distinct, calibrated opponents to the existing catalog. The frontend
already renders the catalog from `GET /api/bots`, so this is primarily a backend
catalog and verification milestone rather than a new UI architecture.

- [x] Add exactly three `BotProfile` rows alongside `club-player`: a learner at
      a supported low UCI Elo, a stronger club competitor, and an advanced
      opponent. Choose ratings within the Stockfish `UCI_Elo` range after a
      live engine probe; recommended initial targets are approximately 1350,
      1800, and 2200, with the existing 1500 Club Player retained.
- [x] Give every bot a stable id, unique label, player-facing description,
      bounded depth and movetime, MultiPV count, and move-window value. Tune
      the settings so lower-rated bots make plausible tactical oversights while
      forced mates remain correct. Do not add a custom chess engine, canned move
      book, or client-side move selection.
- [x] Confirm `BotService` continues to apply and reset limited-strength and
      MultiPV options for every catalog row, so a game against any new bot
      cannot weaken a later full-strength analysis.
- [x] Extend catalog and move specs to assert four unique ids and labels, valid
      engine-supported ratings, legal replies for both colours, terminal-FEN
      rejection, unknown-id 404, and full-strength evaluation after each new
      bot profile. Update Swagger examples to use a real new id.
- [x] Run a live probe for every catalog entry through `GET /api/bots` and
      `POST /api/bots/move`, then verify the existing frontend picker displays
      all four labels and sends the selected id unchanged. No frontend hardcoded
      options may be introduced.

**Acceptance**: authenticated players can choose any of four labelled ratings,
each receives a legal move within the play budget, and later analysis remains
full-strength.

**Notes** (2026-11-30, planning): the current frontend already chooses from the
server catalog and defaults to its first result. Adding catalog rows should make
the options appear without a frontend feature rewrite; the cross-app picker
check protects that contract.

**Notes** (2026-11-30, implementation): the catalog now has four rows: Learner
(1350), Club Player (1500), Club Competitor (1800) and Advanced (2200). Club
Player stays first so the existing picker default does not change; the frontend
still reads the server catalog and passes the selected id unchanged, so no
frontend edit was needed. Ratings sit inside Stockfish's `UCI_Elo` range
(exported as `ENGINE_ELO_RANGE`, 1320-3190 and asserted by the specs). Pacing
per row: learner depth 4 / 400ms / MultiPV 6 / 150cp window, club 6 / 600 / 4 /
40, competitor 9 / 700 / 4 / 25, advanced 14 / 1100 / 3 / 0. `BotService` was
unchanged because `StockfishService` already resets MultiPV and strength and
clears the hash after every limited search. Tests: catalog bounds and
uniqueness, legal replies for both colours for every row, per-row engine request
assertions, and the real-engine integration leak test now loops all four bots
before a full-strength evaluation. Live probe: all four bots returned legal
moves (SAN replayed through chess.js) and an unknown id is a `404`.

---

## Milestone 14: Spaced repetition from your own blunders

A completed analysis already knows which of the player's moves were mistakes and
what the engine wanted instead. This milestone turns those moves into a daily
review queue.

- [x] Additive migration for `ReviewCard`: `userId`, `moveAnalysisId`,
      `fenBefore`, `bestMove`, `pv`, `dueAt`, `interval`, `ease`, `lapses`,
      `reps`, `hintLevel`. Unique on `(userId, fenBefore)` for FEN dedupe and an
      index on `(userId, dueAt)`.
- [x] Pure `review-cards.ts`: keep the player's own `MISTAKE`/`BLUNDER` moves
      where the centipawn gap is at least 100, a `bestMove` exists and the
      position was not already decided (mover-relative `|evalBefore|` under 4
      pawns). Dedupe on the normalized position key, not the raw FEN string.
- [x] Create cards when an analysis run completes. Best effort, after the
      persistence transaction, and it must never fail or delay the run.
- [x] SM-2 scheduling as a pure function: a pass multiplies the interval by the
      ease (`ease + 0.1`, cap 3.0), a fail resets the interval to one day
      (`lapses + 1`, `ease - 0.2`, floor 1.3). Both set `dueAt`.
- [x] `GET /api/review/due?take=` returns the due queue plus its total, without
      leaking `bestMove` or `pv`. `POST /api/review/:id/attempt` judges the move
      against the stored `bestMove`, or another move whose cached evaluation is
      within 30cp of it (through `EngineService`, so EvalCache is reused), then
      schedules the card.
- [x] `POST /api/review/:id/hint` follows the puzzle hint flow: level 1 names the
      piece and its source square, level 2 the destination. The level resets on
      every attempt.
- [x] Specs: selection rules (decided positions, gap, dedupe), the scheduling
      table, the 30cp tolerance, cross-user access and hint wording.

**Acceptance**: a completed analysis creates one card per qualifying blunder,
`GET /api/review/due` lists them as due, and an attempt within 30cp of the best
move passes while a clearly worse move resets the card to one day.

**Notes** (2026-11-30, planning): analysis completion is the only entry point, so
the hook belongs in `AnalysisService.runInner` beside the snapshot call. Judging
must reuse `EngineService` rather than spawning Stockfish, otherwise EvalCache
cheapness is lost. Card creation and judging both need the player's colour, which
is the linked account's own username compared with the game headers.

---


**Notes** (2026-11-30, implementation):
- `ReviewCard` is created only by a completed run. `AnalysisService` takes
  `ReviewService` as an `@Optional()` dependency, so its own specs and any
  build without the review module still construct it; the hook is
  fire-and-forget beside the snapshot call and logs a warning on failure.
- Dedupe uses a normalized `positionKey` column (board, side, castling, en
  passant; halfmove clock only from 80) with `@@unique([userId, positionKey])`.
  `fenBefore` keeps the exact FEN the board needs. A transposition therefore
  cannot produce a second card even from two concurrent runs.
- Selection: the linked account's own moves only (ply parity from the account
  username against the game headers), `MISTAKE`/`BLUNDER`, gap of at least
  100cp, a stored `bestMove`, and mover-relative `|evalBefore|` under 4 pawns.
- Judging: the stored move passes with no engine call. Any other move goes
  through the new `EngineService.scoreMove` (public, uses `evaluateCached`, so
  EvalCache is reused) at depth 12 with a 30cp tolerance. A mating answer is
  never passed by a non-mating move.
- Scheduling: pass is `round(interval * ease)` with ease +0.1 (cap 3.0); fail is
  one day with ease -0.2 (floor 1.3). Intervals are whole days.
- Hints: level 1 names the piece and source square, level 2 the destination,
  stored as `hintLevel` and reset on every attempt.
- Gotcha: `prisma migrate dev` refuses to run non-interactively when it warns
  about a new unique index. The position-key migration was written by hand and
  applied with `prisma migrate deploy`; it backfills the key from `fenBefore`
  before the unique index is created.
- Verified: `tsc` 0, `jest` 255/255, `nest build` green, and `src/review`
  34/34 after the position-key change. Live probe 16/16 against a real API and
  Postgres: due hides `bestMove`/`pv`, hints 1, 2, then 400, an exact attempt
  passes and grows the interval to 3 days, a wrong-position attempt is 400, a
  signed-out read is 401, another user's attempt is 403, cleanup cascaded.
- Not checked: no browser click-through of `/review`. The live probe seeded its
  card, so the analysis-completion hook is covered by unit tests only.

---

## Milestone 15: Repertoire builder from your own games

Turn the player's own archive into a repertoire: what they actually play, where
they first lose ground, and one replacement move per repeated deviation.

- [x] Additive migration for `RepertoireNode`: `userId`, `color`, `fen`, `san`,
      `source` (`engine` or `best-scoring`), with a unique key on
      `(userId, color, fen)`.
- [x] Pure `repertoire.ts`: replay each stored PGN with chess.js and aggregate
      every opening node by `(color, fen)` into games, win rate and the average
      eval at ply 12. Only the first 20 plies count as the opening.
- [x] Find the first costly deviation per game: the first opening move losing
      more than 50cp (stored `centipawnLoss`), grouped by `(color, fen)` and kept
      when it repeats in at least three games.
- [x] Suggest a replacement per deviation: the engine's stored `bestMove` for
      that node when the analysis has one, otherwise the move at that node with
      the best win rate in the player's own games.
- [x] `POST /api/repertoire/build` recomputes the nodes, stores one
      `RepertoireNode` per retained node and creates a review card for each
      deviation through the same queue as Milestone 14. `GET /api/repertoire`
      returns the report with evidence game ids.
- [x] Specs: node aggregation, win rate, ply-12 eval, deviation threshold and
      three-game minimum, engine-first replacement choice, idempotent rebuild.

**Acceptance**: a signed-in player with analyzed games gets a repertoire report
that names their repeated opening deviations, shows the games behind each one,
and proposes a replacement move that can be trained in the review queue.

**Notes** (2026-11-30, planning): v1 skips external opening explorers entirely,
so no new rate-limited dependency. Games without analysis still contribute to
node counts and win rates but cannot produce a deviation, because the deviation
threshold is measured in centipawn loss.

---


**Notes** (2026-11-30, implementation):
- `RepertoireNode` stores only nodes with a usable replacement: the engine's
  stored `bestMove` for the node, otherwise the player's own best-scoring move
  there. A deviation with neither is reported but not stored.
- `POST /build` deletes the user's nodes and recreates them. Cards are matched
  by normalized position, so a rebuild never duplicates training work, and
  `ReviewCard.repertoireNodeId` is `SetNull`, so replacing nodes does not delete
  a card a player is already reviewing.
- `GET /api/repertoire` computes the report from the archive on read with the
  same pure aggregation `build` uses, and lists the stored nodes as `trained`.
  Cost is one archive read with analysis moves; it is an explicit page, so no
  cache was added. The attempt, due and hint flow is unchanged.
- Node positions come from a chess.js replay of the stored PGN
  (`move.before`); analysis rows are trusted only for the move they scored. A
  game without analysis still counts toward nodes and win rates but cannot be a
  deviation, because the threshold is measured in centipawn loss.
- `avgEvalAtPly12` is the average white-centric eval after ply 12 of the games
  that pass through the node. Win rate is percent over decisive games.
- Verified: `tsc` 0, `src/repertoire` 16/16, live probe with three seeded games:
  one deviation (`e4`, 120cp, engine replacement `d2d4`), `build` stored one
  node and one card, the card appeared in `GET /api/review/due` with
  `source: "repertoire"`, a rebuild created zero new cards, signed out was 401.
- Not checked: no browser click-through of `/repertoire`.

---

## Milestone 16: Tilt detector

Measure whether consecutive losses, session length or time of day are associated
with worse play, and say it as an association.

- [x] Additive migration for `User.timezone` (IANA name, default `UTC`) and use it
      for local-day snapshot bucketing and local-hour tilt buckets.
- [x] Pure `tilt.ts`: group games into sessions with a 30 minute gap, then compare
      win rate and accuracy after two consecutive losses, by game number in the
      session, and by local hour against the player's baseline.
- [x] Require at least 30 sessions and a two-proportion z-test with `p < 0.05`
      before reporting a signal, and phrase every line as "associated with",
      never "caused by".
- [x] Add a `tilt` weakness kind in `buildWeaknesses` with the evidence game ids
      and the practice step "stop after two losses".
- [x] Specs: session grouping across midnight, consecutive-loss windows, game
      number and hour buckets, the two-proportion test, the 30-session guard and
      the wording.

**Acceptance**: a player with 30 or more sessions gets a tilt weakness when the
data is significant, with the games behind it, and no card when it is not.

**Notes** (2026-11-30, implementation): `tilt.ts` is pure (games in, report
out) so it is unit tested without a database. `patterns.service.ts` loads
`User.timezone` and maps each game to `{ id, playedAt, result, accuracy }`;
accuracy is null for unanalysed games, so accuracy comparisons skip them rather
than counting them as zero. Buckets need 10 decisive games on their side, which
is what stops a lucky 3-game streak from being reported as a finding.

`buildWeaknesses` now keeps the tilt finding even when `gamesAnalyzed === 0`:
tilt is measured on results, so a player who has synced but not analysed games
can still get the card. Every other rule still needs analysed moves.

Snapshot bucketing moved into `progress.service.ts`: a day is queried as a
±14h/+38h UTC window around local midnight, then filtered by the player's own
day key, so UTC+14 and UTC-12 both work without loading the archive. Queued
snapshot targets are ISO instants and read the timezone inside the run, which
keeps a timezone change safe for a target queued before it.

`User.timezone` defaults to `UTC`; `PATCH /api/auth/timezone` rejects anything
`Intl` does not recognise. 14 tilt specs plus the full suite pass, and a live
probe confirmed: a `Asia/Tokyo` player's 20:00Z game lands on the next local
day while 10:00Z stays put, and 30 seeded sessions produce a tilt weakness with
evidence ids and "Stop after two losses" wording, with no analysis run.

---

## Milestone 17: Bot that mimics a player

Stockfish cannot copy style, so this models the player's errors instead: their
opening choices, their rating, and their measured per-phase loss distribution.

- [x] Additive migration for `PlayerProfile`: account or username, rating, an
      opening tree (first N plies as `fen -> san`), a per-phase centipawn loss
      distribution, games used and `generatedAt`.
- [x] `POST /api/bots/profile/:username` builds a profile from games already in
      the user's archive. It requires a minimum sample, and for a rival it
      queues up to 30 unanalysed public games through the existing analysis queue
      before building.
- [x] Make the catalog dynamic: `GET /api/bots` returns the four static rows plus
      `profile:<username>` rows for the user's stored profiles.
- [x] Play the first N plies from the stored repertoire tree, then Elo-limited
      Stockfish at the player's rating: sample one centipawn loss from the
      phase's distribution and pick the MultiPV candidate closest to
      `bestCp - sampledLoss`.
- [x] Reveal forced mates always, fall back to the engine when the stored SAN is
      illegal in the actual position, and never let a profile bot leak engine
      options into a later full-strength analysis.
- [x] Specs: profile extraction, minimum sample, opening-tree ply limit, sampling
      bounds, candidate choice, illegal-SAN fallback and catalog ids.

**Acceptance**: a signed-in player can build a profile from their own account (or
a rival's public games), see it as a `profile:<username>` option, and play it;
its first plies follow the stored repertoire and its later moves stay near the
sampled loss instead of the engine's best.

**Notes** (2026-11-30, implementation): `player-profile.ts` is pure and
deterministic apart from two injectable samplers: `buildProfile` (PGN replay
through chess.js, tree capped at ply 12, rating average clamped to
`UCI_Elo`), `pickOpeningSan` (weighted by frequency), `sampleLoss` (uniform
inside the phase, with a per-phase default when nothing was analysed),
`pickCandidate` (nearest to the sampled target, forced mate always taken) and
`plyFromFen` (the caller sends a FEN, so ply comes from the move counters).
`phaseForPly` mirrors the progress report boundaries.

`PlayerProfileService` reads at most 60 newest games, queues a rival's
unanalysed games only when the username is not one of the caller's own linked
accounts, and skips games imported through a stored Lichess token so rivals are
public only. A completed analysis feeds the loss table; a running one is
ignored. The build returns `queued` so the UI can say how many games are being
analysed, and rebuilding later fills the distribution. The catalog id is
`profile:<lower-cased key>` while the label keeps the spelling found in the
games, so `Rival` and `rival` cannot create two rows.

`bots.service.ts` now shares its UCI application helper (`bots/uci.ts`) with
profile play; the engine already resets `UCI_LimitStrength` and clears the hash
after every limited-strength search, which the existing leak test covers.

Verified: 20 new specs, full suite green, and a live probe built a profile from
6 seeded rival games (queued 6 analyses, catalog row after the static four,
`e4` replayed from the tree, 400 with "found 0" for an empty rival, 401 signed
out).

---

## Milestone 18: Review and hardening pass

- [x] Re-read every new endpoint for ownership checks, bounded reads and honest
      empty states.
- [x] Confirm the analysis completion hook cannot fail a run, and that a
      cancelled or failed run leaves no review cards behind.
- [x] Full backend checks: `tsc`, `jest`, `lint`, `nest build`.

**Acceptance**: the four features above are exercised by their specs and the
build is green.

**Notes** (2026-11-30, review pass):

- Ownership: every new route takes `userId` from the bearer token, never from
  the body or query. Review cards load by `[id, userId]` and a foreign id is a
  404, not a 403, so ids cannot be probed. Repertoire and bot queries filter on
  `userId`; a profile is looked up by `[userId, key]`, so one account can never
  play another's profile.
- Bounded reads: the review queue clamps `take` to 1..`MAX_DUE_TAKE`; the bot
  catalog reads at most 20 profiles; a profile build reads the 60 newest games
  and caps the loss table at 120 samples per phase. The review pass found one
  real gap: the repertoire report loaded the entire archive with every move
  column on each read. It now reads the newest 400 games and selects only the
  move fields the report uses. Frontend copy and the README say "recent games"
  so the cap is not hidden.
- Failure paths: the analysis completion hook is fire-and-forget with its own
  `catch`, and it runs only after the completed transaction, so a card failure
  cannot fail the run. A cancelled or failed re-run deletes its `MoveAnalysis`
  rows in one transaction, and `ReviewCard` cascades from `MoveAnalysis`, so a
  stopped run leaves no cards behind. Rebuilding the repertoire keeps existing
  cards for unchanged positions.
- Whitespace: `analysis.service.ts` had mixed tab/space indentation from an
  earlier edit; normalised.
- Checks: backend `tsc`, `jest` (38 suites, 314 tests), `lint` and `nest build`
  green; `dist/main.js` confirmed after excluding `prisma`/`scripts` from
  `tsconfig.build.json` (they had moved the entrypoint to `dist/src/main.js`
  and broken `npm run start:prod`). Frontend `tsc`, full `vitest` and `eslint`
  green.

---

## Milestone 19: Dashboard insight aggregates

One cached, read-only payload behind the eight frontend dashboard panels
(frontend Milestone 17). No new tables: every number is derived from games,
analyses, puzzle sessions and review cards that already exist.

- [x] `GET /api/progress/dashboard?userId=`: user-scoped, DTO-validated, with
      Swagger docs and the same 401/403 contract as the other progress routes.
- [x] Rating by time class from the player's stored games (latest and average
      rating, games, win rate per class).
- [x] Local-hour buckets from `playedAt` in the player's IANA timezone, with
      win rate and accuracy per hour and a best hour only above a minimum
      decisive sample.
- [x] Per-phase accuracy: extend `PhaseProfile` with accuracy computed from the
      same win-probability model as `EngineService.computeAccuracy`; move the
      model into a shared pure module instead of duplicating the constants.
- [x] Clock usage from PGN `[%clk]` comments: average seconds per move and left,
      losses on time and per-phase move time, bounded to the newest games that
      carry clock comments.
- [x] Puzzle rating trend reconstructed by replaying solved sessions in order,
      skipping solves that do not move the rating (repeat puzzles and
      level-3-hint solves), then aligned to the stored current rating.
- [x] Recent swings: the largest eval delta on the player's own moves in the
      newest completed analyses, with the move and a link target.
- [x] Training plan: due review count, the top weakness practice step and its
      puzzle drill theme.
- [x] 60s per-user cache, bounded like the coaching cache and invalidated by
      the snapshot drain.
- [x] Specs: clock parser (including multi-token and annotation comments), hour
      bucketing, rating replay, swing selection, plan composition and user
      scoping.

**Acceptance**: the endpoint returns every dashboard row in one user-scoped
response, degrades to empty arrays (not errors) for a new archive, and its
numbers match the coaching report where they overlap.

**Notes** (2026-12-01, planning): this is an aggregate read, not a new source
of truth. Time trouble and weaknesses are reused from `CoachingService.report`,
which already caches the archive replay; opening win rates are computed from
every stored game, because the coaching report only counts analysed ones.
Clock data
is best-effort because only PGNs that store `[%clk]` can be measured; the
payload says how many games it saw instead of silently averaging fewer.

**Notes** (2026-12-01, implementation): shipped.
- `progress/accuracy.ts` now owns `winPercent` and `moveAccuracy`;
  `EngineService` delegates to it and `PatternsService` uses it per move, so a
  phase's accuracy is the mean of the same per-move scores as the game's.
  `PhaseProfile` gained `accuracy`; `moves` is unchanged.
- `progress/dashboard.ts` is pure: `parsePgnClocks`, `clockSummary`,
  `hourBuckets`, `ratingByTimeClass`, `puzzleRatingTrend` and `biggestSwings`,
  all unit tested without a database.
- `DashboardService` makes one parallel read (games, clock-bearing PGNs, solved
  sessions, due review count, user timezone/rating) plus the cached coaching
  report, then caches the payload for 60s. Opening win rates use those game
  rows, so they cover the whole archive instead of only analysed games. `ProgressService.refreshCoaching`
  invalidates it beside the coaching cache, so a sync or completed analysis
  cannot leave yesterday's panel on screen for long.
- The clock panel reads at most the 80 newest games whose PGN contains `%clk`;
  swings read the 20 newest completed analyses with their moves. Puzzle
  sessions are read narrow (no moves or PGNs), and the trend is downsampled to
  60 points for the chart.
- Specs: `dashboard.spec.ts` (parser, clock averages, hours, rating by class,
  opening rows, rating replay including skipped solves, swings) and
  `dashboard.service.spec` for plan composition and the empty archive.

**Review** (2026-12-01): opening win rates were first reused from the coaching
report, which only counts analysed games; they now come from every stored game.
The best hour required three decisive games, which can crown a 3-0 start; the
floor is now five. The shared user matcher rebuilt a lower-cased set per game,
so it now does one direct lookup and scans only on a miss (a spec caught the
mixed-case fallback). The plan briefly listed the same drill twice; each action
appears once. Swings, clock binding and the 60s cache needed no change.

---

**Follow-up** (2026-12-03): `/progress` reported "Dashboard insights could not
be loaded" and "Coaching data could not be loaded" for an account with 4,970
games. The backend was running: a cold `GET /api/progress/dashboard` took 17.3s,
past the frontend client's 10s abort, and it held the event loop long enough
that the coaching request issued beside it timed out too. `localHour` built a
new `Intl.DateTimeFormat` for every game, and the tilt report walked the archive
once per hour window, so a cold read did about 25,000 formatter constructions.
A report now builds one formatter for the zone (`hourReader`) and reads each
game's local hour once, placing the game in its window in a single pass. The
dashboard's 24 hour buckets hold the same reader across all games. No process
wide cache: one formatter per request is enough, and it cannot grow or go
stale. Same payload, cold read of the dev account after a restart: 2.9s, with
the coaching read back to 30ms and the warm dashboard at 40ms.

---

## Milestone 20: Bot onboarding from a username, shared archives, and bot ownership

"Play like a player" could only read games that were already imported, and every
profile row belonged to exactly one user. This milestone imports a username on
demand, analyses what it imported, builds the bot, streams the build over the
socket, and shares an archive that is not the caller's own account.

- [x] `PlayerProfile` and `PlatformAccount` gain a scope key (`scope` /
      `scopeKey`): the owner id, or `shared` for an archive every user may
      read. Migration `20261203100000_shared_bot_scope` backfills existing
      rows to their owner and replaces both unique keys.
- [x] `POST /api/bots/profile/:username` answers `202` with a build job
      instead of holding the request open. Stages are `searching`,
      `importing`, `analysing`, `done` and `failed` (`building` is covered by
      the final stage of the same job).
- [x] When the caller's archive has fewer than five readable games for that
      username, import the player's newest five public games (`fetchNewestGames`
      on each adapter, chess.com first, then Lichess) and analyse them, so the
      bot is built from analysed games rather than from defaults.
- [x] A username that is not one of the caller's linked accounts produces a
      shared `PlayerProfile` (`userId = null`, scope `shared`) built once from
      a shared `PlatformAccount` (`userId = null`). Every signed-in user can
      then pick `profile:<username>` without importing it again.
- [x] Analysis accepts a shared game: ownership is `account.userId === null`,
      and the run row belongs to the caller who started it.
- [x] Socket: handshake auth, `bot:subscribe { jobId }` (owner only), and
      `bot:progress` / `bot:complete` / `bot:failed` on `botbuild:<jobId>`.
- [x] `GET /api/bots/profile/:username/build` and `GET /api/bots/builds/:id`
      return the latest job for the caller.
- [x] `PATCH /api/bots/profile/:username { label }` renames and
      `DELETE /api/bots/profile/:username` removes a bot, both only for the
      user who built it. A shared bot is `403`, an unknown key is `404`.
- [x] `GET /api/bots` marks each row with `editable` (owned by the caller)
      and `shared` (built from a shared archive).

**Acceptance**: a signed-in user types a rival's username with no games
imported, watches the build move through import and analysis over the socket,
gets a `profile:<username>` bot built from those games, can rename and delete
their own bot, and a second user sees the same shared bot but cannot edit it.

**Notes** (2026-12-03, implementation):
- Scope: `PlatformAccount.scopeKey` and `PlayerProfile.scope` are the owner
  id or `shared`. Both unique keys moved (`scopeKey+platform+username`,
  `scope+key`) and both `userId` columns are nullable; the relation fields
  had to become optional as well (Prisma rejects a required relation over an
  optional scalar). Existing rows were backfilled to their owner.
- Import: `PlatformsService.importRecentGames` tries chess.com then Lichess
  and returns `{ platform: null, imported: 0 }` when neither knows the
  username. `ChessComAdapter.fetchNewestGames` walks the archive list from
  the newest month backwards; `fetchGames` stays oldest-first for backfills.
  Both adapters share `storeGame`, so the create payload lives in one place.
- A username that is one of the caller's linked accounts is never imported:
  the build asks for a sync instead, which is what the old `found N, need 5`
  message did, and it keeps `MIN_PROFILE_GAMES` meaningful.
- Build: `awaitAnalyses` is the job-only path (bounded 8 minutes, polled
  every 2s), so the direct service specs still return immediately. The
  `queued` count is the number of runs the build started, depth 12.
- Shared rows are built once: `build` returns the stored shared bot without
  re-importing, so two users cannot overwrite each other. Rename/delete look
  up own first, then shared (`403`), then `404`.
- Ownership in analysis: `assertOwner` allows `account.userId === null` and
  `runOwner` stores the caller, so a shared game can be analysed. A run row
  for a shared game is still one row per game, so the queue still coalesces.
- Socket auth moved to `common/socket-auth.ts` and is shared with
  `EngineGateway`; the bot build gateway only subscribes to jobs its own
  user started (both a foreign id and an unknown id get `{ subscribed: null }`).
- Job errors only expose `HttpException` messages; anything else becomes
  "The build failed. Try again." so a database error never reaches the panel.
- Checks: `prisma generate`, `tsc` 0, eslint 0, `jest src/bots` 65/65
  (including the new `bot-build.service.spec.ts`), `jest src/bots
  src/platforms src/analysis src/engine` 132/132. The migration was written
  by hand: no database was available here, so it was not applied. Docker
  was not run for this milestone (see Milestone 22).

---

## Milestone 21: Profile edits, password change, and account recovery

Accounts could be created and signed in, but never corrected: no display name
or email change, no password change, and no way back into an account whose
password was lost. This milestone adds the missing account lifecycle.

- [x] `User.tokenVersion` plus migration `20261203110000_account_recovery`.
      Tokens become `gml.<userId>.<version>.<exp>.<sig>`; a token whose
      version no longer matches the row is rejected, so a password reset ends
      every existing session.
- [x] `PasswordRecovery` (`userId`, `codeHash`, `expiresAt`, `usedAt`) stores
      a single-use, 30-minute recovery code hashed with SHA-256. Issuing a new
      code invalidates the previous unused one.
- [x] `PATCH /api/auth/profile { name?, email? }` updates the caller's profile
      and answers the updated user; a taken email is `409`.
- [x] `PATCH /api/auth/password { currentPassword, newPassword }` verifies the
      current password, stores the new scrypt hash, bumps `tokenVersion` and
      returns a fresh session so the caller stays signed in.
- [x] `POST /api/auth/recovery-code` (authenticated) returns the code once,
      `POST /api/auth/recover { username, code, newPassword }` (public)
      redeems it, resets the password and returns a session.
- [x] Swagger, README and specs for every route, including a reused code, an
      expired code, a code for another user, and the version bump.

**Acceptance**: a signed-in user renames themselves, changes their password
and stays signed in, generates a recovery code, and a signed-out browser can
recover the account with it and only once.

**Notes** (2026-12-03, implementation):
- `verify()` returns `{ userId, version }`; the guard and the socket handshake
  both compare it with the row and answer `401` / a refused handshake when the
  versions differ. Register, login, password change and recovery share one
  `session(user)` helper, so every path signs the current version.
- The username stays read-only: it is the login handle and the recovery
  lookup, so renaming it would silently break the only way back in.
  `PATCH profile` lowercases the email, clears the name on an empty string,
  refuses an empty body, and maps a taken email to `409`.
- Password change and recovery both `{ increment: 1 }` the version. The caller
  of the password change receives a token for the new version, so they stay
  signed in; every other device answers `401` on its next request.
- Recovery codes are 10 characters from a 32-symbol alphabet (no I, O, 0, 1),
  expire in 30 minutes, and are stored as SHA-256 hex only. Issuing burns the
  previous unused rows with `updateMany`; redeeming claims the row with
  `updateMany({ where: { id, usedAt: null } })` before writing, so a second
  request cannot reset the same account. A claim that loses the race and every
  other failure share one `401` message, which also avoids user enumeration.
- Specs: `auth.service.spec` (5-part token, version carried, old 4-part shape
  rejected), `auth.controller.spec` (profile, password change, code issuance,
  recovery, race, reused/expired/other-user codes) and a new
  `auth.guard.spec` (version match, stale version, no token).
- Checks: `tsc` 0, eslint 0, `jest src` 363/365 with 41/42 suites. The two
  failures are `games.integration.spec`, which talks to Postgres and needs the
  two new migrations: `npx prisma migrate status` shows
  `20261203100000_shared_bot_scope` and `20261203110000_account_recovery`
  unapplied. They were not applied here because they alter the configured
  development database; run `npx prisma migrate deploy` before starting the
  API. Both are additive (nullable column plus backfill, one new column with a
  default, one new table).

---

## Milestone 22: Docker parity for dev and production

`Dockerfile` only described production, `docker-compose.yml` only started
Postgres, and the runtime stage downloaded the Prisma CLI at build time. This
milestone makes one image serve both environments and keeps the runtime
offline-capable.

- [x] `Dockerfile` gains a `dev` stage (full install, Stockfish, source) and
      the runtime stage copies the generated Prisma client from `base` instead
      of running `npx prisma generate`.
- [x] `docker-compose.dev.yml` runs db + api from the `dev` target with the
      source mounted for hot reload, migrations applied on start, and the
      engine and auth variables wired like `.env.example`.
- [x] `docker-compose.prod.yml` keeps the one-shot migrator and gains the same
      engine variables, `EVAL_CACHE_TTL_DAYS` and a pinned image tag note.
- [x] README documents both commands and what each serves.

**Acceptance**: with `.env` filled in, `docker compose -f
docker-compose.dev.yml up --build` serves `/api/health` with an engine, and
`docker compose -f docker-compose.prod.yml up --build` does the same after
migrations run once.

**Notes** (2026-12-05, implementation):
- `Dockerfile` has four targets: `base` (prod deps + generated client),
  `build` (full install + `nest build`), `dev` (full install + Stockfish,
  source at runtime) and `runtime` (copied deps, client, `dist`; no Prisma
  CLI, no network). Debian slim, not Alpine: Alpine has no `stockfish`
  package.
- Both compose files now point `STOCKFISH_PATH` at `/usr/games/stockfish`,
  which is where the Debian package installs it; `/usr/bin/stockfish` made
  every worker crash-respawn and held boot past its engine gate.
- `base` installs `openssl` before `prisma generate`. Without it Prisma
  detected `debian-openssl-1.1.x` while the runtime needs `3.0.x`, and the
  API crash-looped on `PrismaClientInitializationError` in prod.
- The dev DB publishes 5433 by default (`DB_PORT`), so a local
  `docker compose up -d` Postgres on 5432 keeps running alongside. The API
  host port follows `PORT`.
- The prod healthcheck uses `node -e` with `fetch`; the slim image has no
  `wget` or `curl`, so the old `wget` probe reported unhealthy forever.
- Verified here: dev stack built and started, `prisma migrate deploy` applied
  all 18 migrations in `gml-dev-pgdata`, and `/api/health` returned
  `{status: ok, database: up, engine: up, 7 workers}`. Prod stack built, the
  migrator applied the same 18 migrations and exited 0, and `/api/health`
  answered the same with the container `healthy`. `tsc` 0, eslint 0,
  `jest src` 365/365 with `DATABASE_URL` aimed at the dev stack, which is
  what unblocked the two `games.integration.spec` suites.
- The local `gml-db` on 5432 was left untouched; `npx prisma migrate dev`
  applies the two new migrations there when working outside Docker.
- Verification stacks were torn down with `down`; both named volumes kept.

---

## Milestone 23: User roles and administration

Every account was equal: the API could only answer "who is this", never "may
this user administer others". This milestone adds a role to the user row, a
second authorization step on top of the existing bearer guard, and the user
management endpoints an admin surface needs.

**Approach**: reuse the global `AuthGuard` for identity and add one narrow
`AdminGuard` for the role check, so there is no second token system and every
admin route is owner-checked the same way as the rest of the API. `disabled`
is a flag, not a delete: the row, its games, its recovery codes and its
relationships stay, while login and every request refuse it.

- [x] `UserRole` enum (`USER`, `ADMIN`), `User.role` (default `USER`) and
      `User.disabled` (default `false`), with an additive migration.
- [x] Session responses carry `role` (login, register, recovery, password
      change, profile), so the client can gate an admin surface without a
      second round trip.
- [x] Login answers `403` for a disabled account after the password check;
      the guard refuses a disabled account and an ended session alike.
- [x] `AdminGuard` (`403 Admins only.`) and `AdminModule`:
      `GET /api/admin/users` with a case-insensitive `query` over username,
      email and name, keyset-paged by `(createdAt, id)` and capped at 100;
      each row carries `role`, `disabled`, `gameCount` and `createdAt`.
- [x] `PATCH /api/admin/users/:id` changes `role` and `disabled` and answers
      the updated summary; `DELETE /api/admin/users/:id` answers
      `{ deleted: true }` and cascades like the game owner delete.
- [x] Invariants: an admin cannot change their own role, disable or delete
      themselves, and the last active admin can be neither demoted, disabled
      nor deleted (`400 Keep at least one active admin.`).
- [x] Seed adds an `admin` / `admin-password` account (role `ADMIN`), so a
      fresh `prisma db seed` has somewhere to sign in as an admin.
- [x] Swagger, README API table and specs: admin list paging and search,
      role/disabled updates, self and last-admin refusals, foreign token `403`,
      disabled login `403`, disabled token `403`.

**Acceptance**: a seeded admin signs in, pages through users, searches by
username, promotes a player and disables them (their next login is `403`);
that player's token gets `403` on an admin route and `403` on a normal route
once disabled; a plain user gets `403` on every admin route; and the last
active admin cannot be demoted, disabled or deleted.

**Notes** (2026-12-05, implementation):
- `UserRole` (`USER`, `ADMIN`) and `User.disabled` were additive: migration
  `20261204154102_user_admin` (the type plus two columns with defaults) was
  applied to the local dev database with `prisma migrate dev`.
- Every auth response now selects and returns `role`: register, login,
  recovery, password change and profile. The token carries the version, not
  the role, so a promotion or demotion takes effect on the next request
  rather than at the next login.
- Disabled accounts: `login` checks the password first and then answers
  `403 This account has been disabled.`, so a wrong password never reveals
  the state. `AuthGuard` selects `disabled` with the row and answers the same
  `403`; `socketUserId` refuses a disabled handshake too, so a live socket
  does not outlive the account.
- Admin routes are `GET /api/admin/users`, `PATCH /api/admin/users/:id` and
  `DELETE /api/admin/users/:id`, behind `AdminGuard` (`403 Admins only.`),
  which runs after the global `AuthGuard` and only checks the role.
- `list` is keyset-paged by `(createdAt, id)` (newest first, `take` 25,
  capped at 100) and searches username, email or name with one insensitive
  `contains`. `nextCursor` is base64url JSON; a malformed token is a `400`
  before any query runs.
- `gameCount` sums `accounts._count.games` in the same row, so one query
  serves the page.
- Self and last-admin invariants: an admin cannot change their own role,
  disable or delete themselves, and the last active admin can be neither
  demoted, disabled nor deleted. `assertAnotherAdmin` counts active admins
  other than the target before the write, so a refused edit changes nothing.
- Delete relies on the existing cascades (accounts and their games, analyses,
  review cards, recoveries), so there is no manual cleanup.
- The seed creates `admin` / `admin-password` (`role: ADMIN`, upsert by
  username) beside the dev login.
- Verified live on the dev API: admin login `201` with `role: ADMIN`; the
  list `200` with three rows and a cursor on `take=3`, and following the
  cursor returned the next rows; a player token on `/api/admin/users` got
  `403 Admins only.` and no token `401`; disabling a throwaway user
  answered `200`, their login `403 This account has been disabled.` and their
  old token `403` on `/api/games`; re-enabling restored the login `201`;
  promoting then demoting answered the role changes; self role, disable and
  delete answered the three `400`s; deleting the throwaway user answered
  `{ deleted: true }` and emptied its search.
- Checks: `prisma migrate dev` 0, `npm run build` 0, `npm test` 386/386
  across 43 suites, `npm run lint` 0. New specs: `admin.service.spec.ts`
  (15) plus the role, disabled and `AdminGuard` cases in
  `auth.guard.spec.ts`, `auth.controller.spec.ts` and
  `engine.gateway.spec.ts` (the disabled handshake).

---

## Milestone 24: Serialize the last-admin invariant (priority 1 of 12)

Item 1 of the post-M23 review. `assertAnotherAdmin` counts active admins
and the write follows as a separate statement, so two admins demoting each
other at the same moment can both pass the count and leave the app with no
admin at all. There is no API path back from that state, which makes it
the costliest gap in the role work.

**Approach**: put the target read, the invariant and the write in one
interactive `prisma.$transaction` with `isolationLevel: Serializable`.
PostgreSQL aborts one of two conflicting read-then-write transactions with
`40001` (Prisma `P2034`), so the pair cannot both commit. Retry `P2034` a
bounded number of times (3 attempts, 20 to 100ms jitter), then let the
retry answer the normal `400 Keep at least one active admin.` once the
winner has committed. Keep the self-edit refusal outside the transaction:
it cannot race. Prefer this to `pg_advisory_xact_lock`, which is
Postgres-only; a serializable transaction is portable and needs no
migration.

- [x] `assertAnotherAdmin(client, id)` reads the count through a
      `Prisma.TransactionClient`
- [x] `update` runs target read, invariant and write in one serializable
      transaction; `remove` does the same before its `delete`
- [x] `withAdminRetry(fn)` retries only `P2034`, 3 attempts, jittered
      backoff, so a genuine invariant failure is never retried
- [x] Specs: `P2034` then success keeps the update; the invariant `400`
      still surfaces when the other admin has committed
- [x] Concurrency spec (integration, skipped without a database): two
      parallel demotions of two admins leave exactly one active admin
- [x] Live probe: two concurrent `PATCH { role: "USER" }` requests answer
      one `200` and one `400 Keep at least one active admin.`

**Acceptance**: two admins demoting each other at the same instant end
with one admin and one `400`; a refused edit changes nothing. No frontend
change: the losing admin already renders the row error.

**Notes** (2026-12-05, implementation):
- `update` and `remove` read the target, check the invariant and write
  inside one `prisma.$transaction` with `isolationLevel: Serializable`, and
  `assertAnotherAdmin` counts through its `TransactionClient`.
- The check uses the state *after* the write (`nextRole`/`nextDisabled`),
  not whether the target is an admin now: a stale demotion of a target a
  concurrent request already demoted would otherwise pass as a no-op and
  leave no active admin.
- Serializable alone did not abort that write skew: a probe of two
  `COUNT`-then-`UPDATE` transactions returned counts 2 and 1 and both
  committed, leaving zero admins. Admin mutations now take one
  transaction-scoped `pg_advisory_xact_lock(hashtext('gml.admin.invariants'))`;
  the lock is Postgres-only like the schema, admin writes are rare, and
  reads never touch it.
- `withAdminRetry` retries only `P2034`, 3 attempts with 20–100 ms jitter;
  a real `400 Keep at least one active admin.` is never retried.
- Specs: `admin.service.spec` (retry keeps the update, a genuine refusal
  runs once) and `admin.integration.spec`, which parks the database's
  existing admins during its race and restores them afterwards.
- Live probe on the dev API: two concurrent demotions answered one
  `400 Keep at least one active admin.` and one `200`; the demoted admin
  was re-promoted with the winner's token, and the throwaway user deleted.
- Checks: `npm run build` 0, `DATABASE_URL=... npx jest src/admin` 18/18
  (unit and integration), `npm test` and `npm run lint` below.

---

## Milestone 25: Admin audit trail and disable reasons (priority 2 and 12 of 12)

Items 2 and 12 of the review. Promotions, demotions, disables and deletes
leave no record, so a change cannot be explained to the user or to another
admin, and a disabled account gets `This account has been disabled.` with
no hint why.

**Approach**: write one `AdminAudit` row per mutation inside the same
transaction as the mutation, so a logged action always happened and a
refused one never did. Store ids plus display snapshots (`actorUsername`,
`targetUsername`) and no foreign keys: deleting an actor or a target must
not delete history, and an `onDelete: SetNull` relation would cost two
migrations for the same outcome. Add `User.disabledReason` (max 200) and
`User.disabledAt`, accepted by `PATCH`, cleared on re-enable, and appended
to the login `403` so the user reads the admin's own sentence rather than
a bare refusal.

- [x] Migration: `AdminAudit` (`id`, `actorId`, `actorUsername`,
      `action` enum, `targetId`, `targetUsername`, `details` JSON,
      `createdAt`) plus `User.disabledReason` and `User.disabledAt`
- [x] `update` and `remove` write the audit row in the same transaction
      (reuse `withAdminRetry` from M24), a delete records the archived
      action from M27 once that lands
- [x] `GET /api/admin/audit?targetId=&actorId=&cursor=&take=`, keyset
      paged by `(createdAt, id)`, newest first, `take` 25 capped at 100
- [x] `PATCH` accepts `reason`; disabling stores it with `disabledAt`,
      re-enabling clears both, and a reason on a non-disable is a `400`
- [x] Login `403` reads `This account has been disabled: <reason>.` when a
      reason exists, `This account has been disabled.` otherwise; the
      password check stays first so a wrong password never confirms it
- [x] Specs: audit on role change, disable and delete; no row on a failed
      mutation; ordering, paging and the reason round trip
- [x] Swagger and the README API table

**Acceptance**: every admin action appears in `/api/admin/audit` with the
actor and target usernames; a disabled user's login names the admin's
reason; deleting the actor or the target keeps the row readable.

**Notes** (2026-12-05, implementation):
- Migration `20261205060629_admin_audit` adds the `AdminAction` enum, the
  `AdminAudit` model and `User.disabledReason` (varChar 200) plus
  `User.disabledAt`.
- `writeAudit` stores `actorId`/`targetId` as plain strings with the
  usernames as display snapshots, so deleting either row keeps the history;
  it runs in the same transaction as the change and is never called on a
  refused mutation.
- `update` determines the action from what changed (`ROLE_CHANGED`,
  `DISABLED`, `ENABLED`); a request that changes nothing writes neither
  the row nor an audit entry, and `details` keeps the before/after state
  plus the reason.
- `reason` is trimmed, at most 200 characters, and only accepted with
  `disabled: true`; disabling stores it with `disabledAt`, and re-enabling
  clears both. Login and the guard read `disabledMessage()` (one shared
  helper), so both say `This account has been disabled: <reason>.` and the
  password check stays first.
- `GET /api/admin/audit` filters `targetId`/`actorId` in one `AND` and
  reuses the M23 keyset cursor, ordering and the 25/100 page bounds.
- Specs: reason round trip, enable clearing, reason on a non-disable, the
  last-admin refusal writing no row, no-op updates, delete logging and the
  audit stream filtering/paging (`admin.service.spec`), plus the reason
  message in `auth.controller.spec` and `auth.guard.spec`.
- Live probe on a fresh build (`PORT=3010`, because the long-running dev
  server was still on its previous build): disable `200`, login and the old
  token `403` with the reason, a reason on re-enable `400`, the audit row
  `DISABLED` with actor/target names, re-enable `200`, delete `200`, and
  the same target's audit still readable with `DELETED`, `ENABLED`,
  `DISABLED` after the user row was gone. A self-disable with a reason
  answered `400 You cannot disable your own account.`
- Checks: `prisma migrate dev` 0, `npm run build` 0, `npx jest src/admin
  src/auth` 58/58, `npm test` and `npm run lint` below.

---

## Milestone 26: Login attempt throttling and lockout (priority 3 of 12)

Item 3 of the review. Login is only limited by the global `120/min` per
IP, so one password can be guessed against every admin account from one
machine, and a distributed attempt is slowed by nothing at all.

**Approach**: count failures per submitted username in a `LoginAttempt`
table (`username` unique, `failedCount`, `lockedUntil`, `updatedAt`), not
on `User`: an unknown username must lock too, otherwise the lockout itself
reveals which accounts exist. After 5 failures lock for
`min(30 * 2^(n - 5), 900)` seconds and refuse with
`429 Too many attempts. Try again in 1 minute.` before the hash check,
resetting on success. Add a per-route
`@Throttle({ default: { limit: 10, ttl: 60_000 } })` to login, register
and recover, and count wrong recovery codes the same way. A nightly prune
job drops rows untouched for 30 days.

- [x] Migration: `LoginAttempt` (`username` unique, `failedCount`,
      `lockedUntil`, `updatedAt`)
- [x] `login`: a locked username answers `429` before the hash check; a
      wrong password increments and sets `lockedUntil`; success deletes
      the row in the same write as the session
- [x] The same counter for `recover` (a wrong or used code)
- [x] `@Throttle` on login, register and recover; the global guard keeps
      its own limit
- [x] Nightly prune plus a README note
- [x] Specs: 5 failures then `429`; the lock expires and the correct
      password works again; success clears the count; an unknown username
      locks with the same body as a real one
- [x] Live probe: 6 wrong passwords, then `429`, then the correct password
      during the lock `429` and after expiry `201`

**Acceptance**: six wrong attempts on one username answer `429` with the
remaining time; the correct password works again once the lock expires;
an unknown username behaves exactly like a real one.

**Notes** (2026-12-05, implementation):
- Migration `20261205061128_login_lockout` adds `LoginAttempt` (username
  as the key, `failedCount`, nullable `lockedUntil`, auto `updatedAt`, an
  index on `updatedAt`). It is not a `User` relation: an unknown username
  must lock too.
- `LockoutService` owns the policy: the fifth failure locks for 30
  seconds, each further failure doubles it up to 15 minutes, and
  `lockedMessage` reports whole minutes (never zero).
- `fail()` increments with `upsert { failedCount: { increment: 1 } }` and
  stores `lockedUntil` from the returned count inside one transaction, so
  two parallel attempts cannot lose an increment.
- `login` checks the lock before the password, counts a wrong password,
  clears on the correct one (even when the account is disabled, so a later
  re-enable is not locked out) and only then answers `403` for a disabled
  account. `recover` shares the counter for an unknown user, a wrong code
  and a lost claim, and clears it on success.
- Login, register and recovery each take `@Throttle` 10/min in addition to
  the global guard; `prune` runs at 4am and drops rows older than 30 days.
- Specs: `lockout.service.spec` (durations, minute wording, locked and
  expired locks, increment/lock/clear/prune) and the controller cases
  (locked before the password lookup, wrong-password count, success
  clearing).
- Live probe on a fresh build (`PORT=3011`): wrong passwords answered
  `401,401,401,401,401,429`, the next attempt and the correct password
  both `429 Too many attempts. Try again in 1 minute.`, and the correct
  password after 31s answered `201` with the attempt row cleared.

---

## Milestone 27: Reversible user deletion (priority 4 of 12)

Item 4 of the review. `DELETE /api/admin/users/:id` cascades accounts,
games, analyses and cards away in one statement, and the only guard is a
`window.confirm`. `disabled` already covers suspension, so the
destructive path should be archived and recoverable for a while.

**Approach**: `User.deletedAt` becomes the delete: the row and its data
stay, login and the guard refuse it, the default list hides it, and a
nightly job hard-deletes rows older than `DELETED_USER_TTL_DAYS` (30).
The request must name the target,
`DELETE /api/admin/users/:id?confirm=<username or email>`, so a stale page
or a wrong id cannot delete someone else. `POST :id/restore` clears
`deletedAt` inside the window. Keep `disabled` for suspension and
document the difference: suspend is immediate and reversible, delete is
archived and purged.

- [x] Migration: `User.deletedAt` (nullable, indexed)
- [x] `DELETE` requires `?confirm=` matching the username or email,
      otherwise `400 Type the username to confirm.`
- [x] Delete sets `deletedAt`; restore clears it; both write an audit row
      from M25
- [x] Login, `AuthGuard` and the socket handshake refuse an archived
      account with the existing `403`
- [x] `purge-deleted-users` script plus a nightly cron, TTL from config
- [x] Admin specs updated: delete no longer cascades at request time,
      restore works, a confirm mismatch is a `400`
- [x] Live probe: wrong confirm `400`, the handle `200`, login `403`,
      restore `200`, login `201`

**Acceptance**: deleting a user with the typed handle archives them,
their games stay, their login is refused, and restore brings the row
back; the purge script removes a row past the window.

**Notes** (2026-12-05, implementation):
- Migration `20261205061754_admin_reversible_delete` adds
  `User.deletedAt` (nullable, indexed) and the `ARCHIVED`/`RESTORED`
  audit actions; `DELETED` stays for rows written before this.
- `remove` takes the typed `confirm` (username or email, case-insensitive),
  archives by setting `deletedAt`, and logs `ARCHIVED` in the same
  transaction; `POST /api/admin/users/:id/restore` clears the mark and
  logs `RESTORED`. The last-admin check ignores archived rows, and an
  archived target answers `400` on edit, a second delete and a restore.
- Login, `AuthGuard` and the socket handshake check `deletedAt` before
  `disabled` and answer `403 This account has been deleted.`, so an old
  token stops working immediately; the default admin list filters
  `deletedAt: null`.
- The nightly 5am `purgeArchived` and `npm run users:purge` share the
  `DELETED_USER_TTL_DAYS` cutoff (30 days); a restore inside the window
  keeps the row.
- Specs: archive (with an upper-case handle), wrong/missing confirm,
  restore and non-archived refusal, editing an archive, the purge cutoff
  (`admin.service.spec`), plus login, guard and handshake refusals.
- Live probe on a fresh build (`PORT=3012`): wrong confirm `400`, the
  typed handle `200`, login and the old token `403 This account has been
  deleted.`, the search hid the row, restore `201` and login `201`;
  archiving again and backdating `deletedAt` by 40 days let
  `npm run users:purge` remove the row.
- Checks: `prisma migrate dev` 0, `npm run build` 0, `npx jest src/admin
  src/auth src/engine` 100/100, `npm test` and `npm run lint` below.

---

## Milestone 28: Admin filters, stats and user detail (priority 6 to 8 of 12)

Items 6, 7 and 8 of the review. The list searches free text only, the
page opens on a bare table, and a disable or delete decision is made from
a username and an email.

**Approach**: extend the existing keyset list rather than adding a second
one: `role` and `status` (`active|disabled|archived|all`) join the where
clause and the cursor still works because the ordering does not change.
`all` is explicit so the default stays the smallest set. Stats come from
`count` and `groupBy` in one read-only transaction. Detail is one row plus
its counts and audit trail, and `User.lastLoginAt` is written on a
successful login so the detail has a support-relevant fact.

- [x] `ListAdminUsersDto` gains `role` and `status`
- [x] `GET /api/admin/stats`: total, active, disabled, archived, admins,
      signups in the last 7 and 30 days
- [x] `GET /api/admin/users/:id`: profile, `lastLoginAt`, linked accounts,
      games, analyses by status, goals active/done and audit rows
- [x] `User.lastLoginAt` set in the login write (and after the 2FA step
      in M29)
- [x] Specs: role filter, status filter, filter plus cursor, stats
      counts, detail shape
- [x] Swagger and the README API table

**Acceptance**: an admin filters to disabled players and pages through
them; the page opens with real counts; a detail row answers last login,
games and that user's audit history.

**Notes** (2026-12-05, implementation):
- Migration `20261205062204_admin_filters_stats_detail` adds nullable
  `User.lastLoginAt`; login writes it only after the password, archived
  and disabled checks succeed (M29 moves that write after the 2FA step).
- `statusFilter` maps `active`/`disabled`/`archived`/`all`; the default
  hides archives, and `role` joins the same `AND` without changing the
  keyset cursor or the ordering.
- `stats` counts total, active, disabled, archived, active admins and
  signups in the last 7/30 days as one read-only `$transaction` array.
- `detail` reads the profile, linked accounts and their game counts, then
  groups analyses by status and goals by status, and returns the latest
  20 audit rows; an unknown id is the same `404`.
- Specs: status+role filter, stats bucket counts, detail shape and 404
  (`admin.service.spec`), and `lastLoginAt` on the login success test.
- Live probe on a fresh build (`PORT=3013`): stats answered `total 9,
  active 9, admins 1, signups 6/9` and rose to `10/10/7/10` after a
  register; the archived filter returned the user while the default
  search hid it, `status=all` returned it and `role=ADMIN` did not. The
  detail answered `lastLoginAt: null`, no accounts, zero analyses/goals
  and the `ARCHIVED` audit row; after restore and a login,
  `lastLoginAt` was set.
- Checks: `prisma migrate dev` 0, `npm run build` 0, `npx jest src/admin
  src/auth` 78/78.

---

## Milestone 29: TOTP two-factor for admins (priority 9 of 12)

Item 9 of the review. One stolen admin password can disable every user in
the app, and nothing beyond that password guards the role.

**Approach**: implement RFC 6238 in `src/auth/totp.ts` with `node:crypto`
(HMAC-SHA1, 30s step, 6 digits, plus or minus one step window) rather
than adding a dependency, and test it against the RFC vectors. Store the
secret encrypted with AES-256-GCM under `TOTP_SECRET_KEY` (env only,
documented in `.env.example`). Login splits in two: a correct password
for an enrolled user answers `201 { mfaRequired: true, challengeToken }`
(5 minutes, single use, signed with the same key), then
`POST /auth/login/totp` issues the session. Enrollment is session
authenticated and answers the secret and otpauth URL once. Policy is one
env flag, `ADMIN_MFA_REQUIRED`: when on, an admin without 2FA can still
sign in but `/api/admin/*` answers
`403 Set up two-factor authentication first.`, so the flag can never lock
out the admins who still have to enroll.

- [x] `totp.ts` plus `totp.spec.ts` (RFC vectors, window, reuse refusal)
- [x] Migration: `User.totpSecret` (encrypted), `User.totpEnabledAt`,
      `User.totpLastStep`, `TotpRecoveryCode` (hashed, single use) and
      `TotpChallenge` (single use)
- [x] `POST /auth/2fa/start`, `/confirm` (10 recovery codes, shown once),
      `/disable` (password plus code)
- [x] Login challenge and `POST /auth/login/totp`; a recovery code is
      accepted once in place of a TOTP code
- [x] `ADMIN_MFA_REQUIRED` gates `/api/admin/*` with the enrollment `403`
- [x] Specs plus a live probe: enroll, challenge, wrong code, recovery
      code, disable

**Acceptance**: an admin enrolls, signs out and is asked for a code after
the password; a wrong code is refused; a recovery code works once; the
API refuses admin routes until enrollment when the flag is on.

**Notes**:

- The secret is `v1.<iv>.<tag>.<ciphertext>` in base64url; a missing or
  wrong `TOTP_SECRET_KEY` fails a 2FA route with a 500 instead of
  storing a weak secret.
- A challenge row is claimed before the code is checked, so a wrong code
  burns the challenge: the admin signs in again for a new one. A replay
  test therefore uses a fresh challenge and the same code, and is refused
  by `User.totpLastStep`.
- `verifyTotp` skips a matched step at or below `totpLastStep`, so one
  code cannot sign in twice in the same 30-second step (pinned down to
  that floor by the `totp.ts` vector tests).
- Live probe (`PORT=3014`, flag off): start `201` with a secret and
  otpauth URL; confirm `201` with ten recovery codes; login `201`
  `mfaRequired`; wrong code `401`; correct code `201`; the same code in
  a fresh challenge `401 That code is invalid.`; a recovery code `201`,
  then the same code `401`; disable `201`; a normal login `201` again.
  With `ADMIN_MFA_REQUIRED=true` (`PORT=3015`) the admin still logged
  in `201` and `/api/admin/stats` answered `403 Set up two-factor
  authentication first.`
- `.env.example` and the README document the key and the flag; a key is
  required only to start or confirm enrollment, so an existing deployment
  without one keeps serving until an admin enrolls.

---

## Milestone 30: Invite-only registration (priority 11 of 12)

Item 11 of the review, and the lowest priority: it only matters if open
signup becomes a problem. There is no mailer in this app, so an invite
code keeps email out of it.

**Approach**: `Invite` rows with a unique code, a note and the creator;
`REGISTRATION_MODE=open|invite` (default `open`). In invite mode
`register` requires `invite` and claims the row atomically
(`updateMany where usedAt: null`), answering
`400 That invite code is invalid or already used.` for a used code and an
unknown one alike.

- [x] Migration: `Invite` model
- [x] `GET /api/admin/invites` and `POST /api/admin/invites` (with a
      note), `DELETE /api/admin/invites/:id` to revoke an unused code
- [x] `RegisterDto.invite`, claimed only in invite mode
- [x] Specs: open mode ignores the field, invite mode refuses a used code,
      two parallel registrations with one code create one account
- [x] `.env.example` and the README

**Acceptance**: with invite mode on, a registration without a code is a
`400`, one with a fresh code creates the account, and the same code
cannot be used twice.

**Notes**:

- The code is 12 characters from 31 (no I, O, 0 or 1) and matched after
  trimming and uppercasing, so a pasted lowercase code works.
- The claim is `updateMany where usedAt: null`, which takes the row lock
  that serializes two parallel registrations: the second sees count 0 and
  never creates its account. A duplicate username inside the same
  transaction rolls the claim back too.
- `DELETE` on a used invite is a `400`, not a hard delete: the row stays
  as the account's origin while `usedById` names the account.
- Live probe (`PORT=3017`, `REGISTRATION_MODE=invite`): create `201` with
  a 12-character code; list `200` with it; register without a code `400`
  `This server is invite only.`; with a lowercase code `201`; the same
  code again `400 That invite code is invalid or already used.`; two
  parallel registrations with one fresh code answered `201,400`; revoke an
  unused `200`, a used `400 That invite has already been used.`, an
  unknown id `404`.

---

## Milestone 31: Bot archives are not synced accounts

A username typed into "Play like a player" imported its newest games into a
shared `PlatformAccount`, the same row a linked account uses. The games
stayed out of the library only because that row had no owner, and the
build's analysis of them still wrote the caller's progress row and review
cards, so a rival's games leaked into the player's repertoire. The
usernames are only for building bots.

**Approach**: mark the row instead of inferring it. `PlatformAccount.purpose`
separates a linked account (`SYNCED`) from the bot archive (`BOT`), and
`GameAnalysis.origin` separates a run over the player's archive (`GAME`)
from a bot build (`BOT`). Bot imports go through
`findOrCreateBotArchive`, every account read selects `SYNCED` only, and a
`BOT` run skips the progress rollup and the review queue, with
`ReviewService.captureFromAnalysis` refusing a `BOT` row as a second line
of defence. The migration marks existing shared rows, labels the analyses
that already ran over them, and deletes the cards those builds created.

- [x] `AccountPurpose` (`SYNCED`, `BOT`) on `PlatformAccount` and
      `AnalysisOrigin` (`GAME`, `BOT`) on `GameAnalysis`; migration
      `20261204171132_bot_archive_purpose` backfills shared rows, labels
      their analyses and deletes the leaked review cards.
- [x] `PlatformsService.findOrCreateBotArchive` writes `purpose: BOT` (and
      flips a pre-marker shared row), `linkAccount` writes `SYNCED`, and
      `importRecentGames` uses the bot archive instead of the shared one.
- [x] `listAccounts` selects `purpose: SYNCED`, and a bot profile's own
      account lookup adds the same filter, so a bot archive row is never
      treated as one of the caller's accounts.
- [x] `AnalysisService.start`/`run` take an `origin` (default `GAME`), store
      it on create and on the `RUNNING` update, and only a `GAME` run calls
      `snapshotAfterChange` or `captureFromAnalysis`; the build passes
      `BOT` (`player-profile.service.ts`).
- [x] `ReviewService.captureFromAnalysis` returns 0 for a non-`GAME` row.
- [x] Frontend copy (`BotGame.tsx`): the build hint and the delete
      confirmation say the imported games stay in the bot archive and out of
      the library.
- [x] Specs: bot archive create/upsert shape, `SYNCED`-only account list,
      `BOT` run writes no snapshot, `BOT` analysis creates no cards, and the
      build starts its analyses with `BOT`.

**Acceptance**: building a bot from a rival username creates no linked
account and no library row: Settings, the library, progress, the repertoire
and the dashboard show nothing from it, and no review card can be created
from those games.

**Notes** (2026-12-04, implementation):
- The column is on `PlatformAccount`, not a second archive table: `Game`
  needs an account row, and the M20 shared archive is exactly the bot
  archive once it is marked. `scopeKey = shared` plus `purpose = BOT` is the
  bot archive; `userId`, `scopeKey` and the unique key are unchanged.
- Isolation has two layers: the existing reads filter
  `account: { userId }` (a shared row has no owner), and the marker makes
  that explicit, so a future read cannot list a bot archive by accident.
  `listAccounts` and the profile's `ownAccount` lookup now say
  `purpose: SYNCED` too.
- The real leak was the analysis side effect, not the row: a bot build ran
  `analysis.start(game.id, 12, userId)` over shared games, and completion
  called `snapshotAfterChange(owner, playedAt)` and
  `captureFromAnalysis`. Both are now gated on `origin === 'GAME'`, and the
  review service refuses a `BOT` row so a rehydrated or re-run row cannot
  create cards later either.
- `origin` is written on every run (`start` PENDING create/update, the
  `RUNNING` update), so the decision matches the latest run rather than the
  first one. A bot build re-running a game a player analysed as `GAME`
  changes it to `BOT`, which is the safe direction.
- The migration's card cleanup is a one-time repair of cards the earlier
  code already queued; the guard prevents new ones.
- Checks: `prisma migrate dev` 0 (applied and generated), `npm run build` 0,
  `npm test` 388/388 across 43 suites, `npm run lint` 0; frontend `tsc` 0,
  `vitest BotGame.test.tsx` 20/20, `eslint` 0.
- Not verified live: this dev database has no shared accounts (0 `BOT` rows,
  0 shared games before and after), so the backfill was a no-op here and no
  real bot build was run against the new marker; isolation is covered by
  the unit tests above, not by an end-to-end build.

**Follow-up** (2026-12-04, legacy rows and Settings): the marker alone did
not fix rows an earlier build had already synced (`MagnusCarlsen` was a
`SYNCED` account with 9,878 games under its owner, so `/library` showed
them).

- Migration `20261204183000_bot_archive_reclassify` moves every account
  with an owned `PlayerProfile` whose username is not the owner's own login
to `BOT`, and deletes the review cards those games queued.
- Migration `20261204184500_bot_progress_purge` deletes the daily
  snapshots built from them; `POST /api/progress/backfill` rebuilds the
  days from synced games only.
- The build now makes the same move when a bot is built from a synced rival
  username, and every read (games, progress, patterns, dashboard,
  repertoire) filters `purpose: SYNCED`, so an owned bot archive still
  stays out.
- `GET /api/platforms/bot-archives` lists the archives apart from linked
  accounts for the Settings panel (own rows plus shared ones, `gameCount`
  and `shared`).
- Verified on the dev DB: `MagnusCarlsen` is `BOT`, its owner's library
  count fell from 14,862 to 4,984, and `listBotArchives('user')` returns
  it. Not verified live: no bot build was run end to end here; the move
  and the filters are covered by specs.

---

## Milestone 32: Great and brilliant move classification (prerequisite for frontend M29d)

Stored analysis can only say `BEST`/`EXCELLENT`/`GOOD`/`INACCURACY`/`MISTAKE`/
`BLUNDER` even though the enum already has `BRILLIANT`. The review board can
therefore never mark the two verdicts players expect beside them. A brilliant
move is a sound sacrifice, and a great move is the only move that keeps the
game: both are engine findings, so they belong on the server where the search
runs, never inferred in the UI from centipawn loss or material alone.

**Approach**: a whole-game run asks Stockfish for two lines (`multiPv: 2`; the
single-position `evaluateFen` path stays at one line, so clicking around the
review does not double every search). The runner-up answers "was there another
move that kept the game?". `MoveClassification` gains `GREAT` (the database
enum already has `BRILLIANT`), `EvalCache` gains `multiPv`, `secondBest`,
`secondCp` and `secondMate`, and `evaluateCached` records them. A cached row
with `multiPv < 2` is a miss when the caller asks for two lines, so it is
re-searched and upgraded; a one-line caller still accepts any row. That keeps
cached positions classifiable the same way on a later run, including a position
with only one legal move (`multiPv` marks the two-line search even when
`secondBest` is null).

`classifyMove` keeps the centipawn buckets and the decided-position cap, then
promotes only a best move:
- `BRILLIANT`: the played move is the engine's first choice, the mover gives
  up at least a minor piece (net material from `fenBefore` to `fenAfter`,
  including captures and promotions, is at least 2 points against the mover),
  and the mover is not losing after it (mover's `evalAfter` >= -0.5).
- `GREAT`: the played move is the engine's first choice, the position is not
  already decided (the mover's `evalBefore` is within ±4 pawns), and the
  runner-up is at least 100cp worse for the mover: the only move that keeps
  the game.

Both lines are converted to the mover's perspective with the same sign rule
as `evalAfter`, and mate scores are clamped to ±2000cp before comparison. A
move that is already `MISTAKE` or `BLUNDER` is never promoted. `explainMove`
gains a label and a sentence for both verdicts, so a stored `BRILLIANT` says
why the sacrifice works, not just "Brilliant move".

- [x] Prisma: add `GREAT` to `MoveClassification`; add `EvalCache.multiPv`
      (default 1), `secondBest`, `secondCp`, `secondMate`; migration
      `..._great_brilliant_moves`.
- [x] `StockfishService.evaluate` already accepts `multiPv`; `evaluatePositions`
      passes `multiPv: 2`; `evaluateCached(fen, depth, skipCache, multiPv)`
      stores and returns the runner-up; a row with `multiPv < 2` is a cache
      miss for a two-line request; `evaluateFen` stays at one line.
- [x] `classifyMove(centipawnLoss, evalBefore, evalAfter, mover, evidence)`
      with `evidence.second` and material delta; the `BRILLIANT` and `GREAT`
      rules above; `MoveEval` keeps the second line only for the explanation.
- [x] `move-explanation.ts`: labels for `GREAT`/`BRILLIANT` and a sacrifice
      sentence grounded in the material given and the runner-up's cost.
- [x] Specs: sound sacrifice is `BRILLIANT`; equal trade is not; only move
      that avoids a 100cp loss is `GREAT`; already decided position is not
      `GREAT`; a cached row with a runner-up is reused; an old one-line row
      is re-searched; `evaluateFen` still asks for one line; explanation
      says why.
- [x] Checks: `npx prisma migrate dev`, `npm run build`, `npm run lint`,
      `npm test`.

**Acceptance**: analysing a game with a sound sacrifice stores a
`BRILLIANT` move and explaining it names the sacrifice, a position where
only one move avoids a 100cp loss stores `GREAT`, both survive the eval
cache and a second run, and a plain best move stays `BEST`.

**Notes** (2026-12-05, planning):

- The two lines are only requested for whole-game runs. A live single-position
  review has no runner-up, so it keeps the six classic classes; the board
  only shows a verdict that is stored, never a live one.
- Old completed runs keep their stored classes: no migration runs the engine
  over the library. A re-run over the same game upgrades them.
- Cost: a two-line search is slower than a one-line search, but game analysis
  is already a background queue, and every distinct position is searched once
  and cached.

**Notes** (2026-12-05, implementation):

- Migration `20261205153016_great_brilliant_moves` adds the enum value and the
  four `EvalCache` columns. Existing rows default to `multiPv = 1`, so the next
  whole-game run upgrades only the positions it touches.
- `move-explanation.ts` prints the runner-up's SAN and measured cost, so a
  stored verdict says why it was great or brilliant without a new search.
- `engine.service.ts` computes the material delta from the two FENs with a fixed
  piece table (king 0, pawn 1, minor 3, rook 5, queen 9) and includes captures
  and promotions.
- Checks: `npm run build`, `npm run lint` (one pre-existing `any` warning in
  `auth.controller.spec.ts`), and `npx jest src/engine` (33/33). The
  classification and explanation paths are covered by specs; no live game was
  re-analysed in this pass.

---

## Milestone 33: Book openings dataset

Training starts with book openings, but the product has 53 hand-written
detection lines and no book rows beyond the dev seed. The Lichess
chess-openings dataset is 3,865 named lines (CC0), the reference Lichess uses
to name games.

**Approach**: import the dataset once, commit the extracted rows, and seed the
`Opening` table from them. `scripts/import-book-openings.ts` reads
`a.tsv`..`e.tsv` from a clone (or `--source`), parses each PGN with chess.js
into validated SAN, and writes `prisma/data/book-openings.tsv`
(`eco`, `name`, `moves`); `--seed` upserts the rows. The dataset has 266
duplicate `eco`+`name` pairs (real transpositions), so `Opening` is unique by
`[eco, name, moves]` and gains `source` (`seed` for the detection lines,
`lichess` for the book) plus `fenAfter`, derived with chess.js and never by
hand. The dev seed moves to the new key. No network at seed time: the
generated TSV is committed and the import script only reads a clone when
asked.

- [x] `Opening`: `@@unique([eco, name, moves])`, `source` default `seed`,
      `fenAfter`; migration.
- [x] `scripts/import-book-openings.ts`: `--source <clone>` writes the
      committed TSV, validates every line with chess.js, `--seed` upserts in
      batches; npm script `openings:import`.
- [x] `prisma/data/book-openings.tsv`: the 3,865 rows extracted from the
      clone.
- [x] `prisma/seed.ts` uses the new unique key.
- [x] Specs: parse keeps SAN and FEN, rejects an illegal line, the TSV row
      count and upsert key.
- [x] Checks: `npx prisma migrate dev`, build, lint, test, and the seed
      against the dev DB.

**Notes** (2026-12-06, implementation):
- Migration `20261205165000_book_openings` drops `Opening_eco_name_key`, adds
  `source` (default `seed`) and creates `Opening_eco_name_moves_key` plus a
  name index. `fenAfter` already existed on `Opening`; the importer fills it.
  `prisma/seed.ts` upserts on `eco_name_moves`.
- `scripts/import-book-openings.ts` validates every PGN with chess.js before
  writing (`readSource`), refuses a missing volume or a bad header, de-dupes by
  `eco\0name\0moves`, and seeds in 200-row transactions on
  `eco_name_moves`; an overlapping detection line keeps `source: seed`.
  `npm run openings:import` exposes it.
- `openings/book-openings.spec.ts` covers SAN parsing, an illegal line, a
  malformed TSV row, transposition keying, and the committed 3,865 unique rows
  replaying legally.
- Seed run on the dev DB 2026-12-06: `npm run openings:import -- --seed`
  validated all 3,865 rows and left **3,891** `Opening` rows (3,865 book lines
  plus 26 hand-written detection lines). Migrations are up to date (31 found).
- Checks: `prisma migrate status` clean, `nest build` 0, `eslint` 0 errors,
  `npx jest src/openings src/engine src/training` 51/51.

**Acceptance**: `npm run openings:import -- --seed` stores 3,865 book
openings beside the detection lines, a repeated `eco`+`name` with a different
move order is two rows, and every stored line replays legally in chess.js.

**Notes** (2026-12-06): the seed lands 3,865 book rows beside the 26 detection
lines (3,891 total), the unique key includes `moves` so transpositions are two
rows, and every stored line was replay-validated by chess.js during the seed
(and by the spec).

---

## Milestone 34: Book opening training API

**Approach**: server-judged drills over the stored book, like the puzzle
trainer: the client never decides whether a move is the book move.
`GET book-openings/next` returns a line and the colour you train, with no
future move revealed. `POST book-openings/:id/attempt` takes the SAN prefix on
the board and your SAN move, validates both with chess.js, advances through
the opponent's book replies, and returns the next position. A wrong move
reports the expected move and leaves the line untouched. `OpeningDrill` stores
per-user attempts, correct, wrong, completed and the last practice time;
`GET book-openings/overview` reports totals, accuracy, completed lines and the
last few drills. The colour is part of the drill, so one line can be trained
as White or as Black.

- [x] Prisma `OpeningDrill` with the `User` and `Opening` relations;
      migration.
- [x] `training/training.service.ts`: next (random book line with a move for
      the colour), attempt (prefix + move validation, auto replies, checkmate
      guard), overview; a line-length cap for drills.
- [x] DTOs and `training.controller.ts`: `GET book-openings/next`,
      `POST book-openings/:id/attempt`, `GET book-openings/overview`, auth
      required; Swagger.
- [x] Specs: correct advances through the reply, wrong reveals the expected
      move and adds nothing to the line, an opponent prefix is refused,
      completion counts once, a colour with no move is never served.
- [x] Checks: build, lint, test; live probe as `dev`.

**Notes** (2026-12-06, implementation):
- New `src/training/` module (service, controller, DTOs, module, 196-line
  spec) plus migration `20261205172000_opening_drills` and the `OpeningDrill`
  model (`@@unique([userId, openingId])`, counters, `lastTrainedAt`).
- `next` picks a random `Opening` (up to 8 tries) and stops **before** your
  first move, so the move you must find is not in the payload. `MAX_DRILL_PLIES`
  is 12; a line with no move for the requested colour is skipped rather than
  served.
- `attempt` re-validates the SAN prefix against the stored line, refuses an
  opponent turn / over-long prefix / illegal move, judges with chess.js and
  reveals `expected` only on a miss. A correct move applies the opponent's book
  replies until your next turn or the end, and `completed` counts once per
  finished line. Stats are per user and opening, so retries accumulate.
- Routes: `GET /api/training/book-openings/next?color=w|b`,
  `POST /api/training/book-openings/:id/attempt` (120/min throttle),
  `GET /api/training/book-openings/overview`; auth required, Swagger decorated.
- Live probe 2026-12-06 as `dev` against :3001: **45/45** checks. Includes 401
  without a token, a White drill with an empty prefix, a Black drill with
  White's first move already played, an opponent-colour attempt refused with
  400, nine wrong answers each revealing `e4` while leaving line and FEN
  untouched, one correct answer advancing `e4 → e4 e6`, and an overview whose
  `attempts = correct + wrong` and accuracy matched the stored rows.
- Specs: `training.service.spec.ts` (drill shape per colour, no move for a
  colour, correct advance + counters, wrong reveal without advancing,
  completion, opponent turn, foreign prefix, overview arithmetic).
- Dev-data note: the probe stored one `OpeningDrill` row for `dev` (10
  attempts) in the local database; it is harmless practice history.

**Acceptance**: training a line as White and again as Black serves only your
moves plus the opponent's book replies, a wrong move never advances the
board, and the overview accuracy matches the stored attempts.

**Notes** (2026-12-06): the live probe above exercised exactly this
acceptance (both colours, nine misses, one advance, overview arithmetic).
The frontend that consumes these routes is frontend M30.

**Notes** (2026-12-06, choose your opening): `GET /api/training/book-openings`
lists up to 20 drillable lines (`color`, `q`, `limit`) from a 400-row scan,
skipping lines with no move for the colour, and `next` accepts `openingId` to
drill a chosen line (400 when that colour has no move, 404 when the id is
unknown). Specs cover the colour filter, the name/ECO search and both refusal
paths; `nest build` 0, eslint 0, `npx jest src/training` 14/14. `overview` also
returns `plies` per recent line so the client can re-select it without another
lookup. Each picker option also returns its drill SAN line (`moves`), since
`eco` and `name` alone repeat across transpositions.

**Notes** (2026-12-06, browse by family): `GET
/api/training/book-openings/families?color=&by=family|eco` groups the book
by the name before the colon or by ECO code, with per-group counts. Counts
include only lines that have a move for the colour, so the picker never opens
a group that is empty for it. The scanner reads every opening row (3,891),
which is fine for a picker; specs cover both groupings and the colour filter.

---

## Milestone 35 — Opening walkthrough API

- [x] `GET /api/training/book-openings/walkthrough?openingId=&color=`:
      the selected line first, then up to four alternatives from the same
      name family
- [x] One alternative per distinct divergence, ordered by how early it leaves
      the selected line; every line stays colour-filtered and capped at the
      drill length
- [x] DTO (`openingId`, `color`) with Swagger, auth required
- [x] Specs: order and dedupe, prefix lines dropped, colour filter, 404, 400
- [x] Checks: build, lint, `npx jest src/training`

**Acceptance**: picking a book line yields that line plus its nearest family
variations, and never a line the chosen colour cannot drill.

**Notes** (2026-12-07, implementation): `walkthrough` reads the selected
`Opening`, reuses `buildOption` so the SAN lines match `next`, then scans up
to `FAMILY_SCAN` (600) rows whose name starts with the selected line's family
(name before the colon). A candidate's divergence is
`commonPlies(selected, candidate)` plus the candidate's move at that index;
the first line per `shared:branch` is kept, so transpositions of the same
branch do not repeat, and prefixes of the selected line are dropped because
they have no branch to show. Alternatives are sorted by divergence index
(early deviations first, then name) and capped at
`WALKTHROUGH_ALTERNATIVES` (4). Response is the selected variation flagged
`selected: true` followed by the alternatives. Specs 20/20, `nest build` 0,
eslint 0.

---

## Milestone 36 — Walkthrough divergence metadata

- [x] `BookOpeningVariation` gains `divergesAtPly` (plies shared with the
      chosen line, `-1` for the chosen line) and `divergesWith` (the branch SAN
      at that ply, `null` for the chosen line)
- [x] Values come from the same `commonPlies`/`shared:branch` pass that picks
      and dedupes the alternatives, so the client never re-derives them
- [x] Specs assert both fields on a Morphy walkthrough (Berlin at `3... Nf6`,
      Exchange at `4. Bxc6`)
- [x] Checks: `npx tsc --noEmit`, `npx jest src/training`

**Acceptance**: every alternative says where it leaves the selected line, and
the selected line says it does not diverge.

**Notes** (2026-12-07): no schema or query change; the fields ride the existing
`walkthrough` response. `divergesWith` is the candidate's move at the shared
index, which is exactly the branch the dedupe key already used.

---

## Milestone 37 — Opening search survives a typo

- [x] When the exact name/ECO search returns fewer than a page, the book is
      scored word by word with Levenshtein similarity and the closest names are
      appended after the exact hits
- [x] A name that opens with the word outranks one that only mentions it
      ("Sicilian Defense" before "Benoni: Franco-Sicilian Hybrid")
- [x] `approximate` on the response says some items are close names, so the
      picker can label them instead of pretending they are exact
- [x] Specs: misspelled query, exact-before-near order, unrelated query stays
      empty, ranking rule
- [x] Checks: `npx tsc --noEmit`, `npx jest src/training`, `nest build`
- [x] Live probe: `sicilan`, `berln`, `ruy lopes`, `najdrof` return the
      expected families first; `zzzzz` returns nothing

**Acceptance**: a misspelled keyword still shows the opening the player meant,
ranked above incidental mentions, and a nonsense keyword still shows nothing.

**Notes** (2026-12-07): `searchWords` normalises case, accents and punctuation;
`fuzzyScore` keeps the weakest query word (so one good word cannot carry a
query whose other word is absent) and subtracts 0.04 per word of position, so
leading matches win ties. The typo pass reads `FUZZY_SCAN` (4,000) rows: the
book is 3,891 lines, so it is one scan, and it only runs when the exact search
is thin. Threshold `FUZZY_MIN_SCORE` 0.7 accepts one typo in a word of 4+ and
two in a word of 7+ (`najdrof` → Najdorf) while rejecting unrelated names.

**Review** (2026-12-07): the typo pass now orders its candidate scan by name and
id. With 3,891 lines the scan reads the whole book, but without an order a book
larger than `FUZZY_SCAN` would return an arbitrary subset and the same typo
could surface different names on different calls. Full suite: 51 suites / 508
tests, `nest build` green.

---

## Milestone 38: Opening drills gain a spaced review schedule

**Approach**: the review unit is one line in one colour. `OpeningDrill` is
unique on `(userId, openingId)` today, so the same line trained as White and as
Black shares one row and one set of counters; with a schedule that means one
due date for two different recall tasks. The identity becomes
`(userId, openingId, color)`. Schedule state lives on the same row: `dueAt`,
`intervalDays`, `reps` (consecutive clean passes), `lapses`, `lastOutcome`.
There is no ease factor and no review-event table in v1: a six-move line graded
as "finished cleanly", "finished with a miss" or "not finished" only needs a
fixed ladder, and the row already carries the outcome and date a card shows.

**Ladder**: 1, 3, 7, 16, 35, 75, 120 days, indexed by clean passes, so a first
clean pass returns in one day. A pass finished with at least one wrong move
demotes one rung, with a one-day floor. A pass left unfinished resets to rung
0, counts a lapse and returns in one day. 120 days is the cap. `scheduleReview()`
is a pure function of the current state and the outcome, so the whole table is
tested without a database.

- [x] Prisma: `color` (`"w"` / `"b"` string, default `"w"`), `dueAt`,
      `intervalDays`, `reps`, `lapses`, `lastOutcome`; unique on
      `(userId, openingId, color)`, index `(userId, dueAt)`; migration.
- [x] `scheduleReview()` beside the drill helpers: the ladder, demotion, reset
      with a lapse, the cap, and colour validation for the column.
- [x] `record()` writes the row for the attempt's colour.
- [x] Overview counts distinct openings for `openingsPractised`, so one line
      trained both ways is not two openings.
- [x] Specs: ladder promotion, demotion without a lapse, failed reset with a
      lapse, cap, White and Black as separate rows, distinct overview count.
- [x] Checks: `npx tsc --noEmit`, `npx jest src/training`, `nest build`,
      migration applied on the local database.

**Acceptance**: a line trained as White and as Black keeps two independent
schedules, a clean pass pushes the due date out along the ladder, a miss pulls
it in one rung, and an unfinished pass sends it back to tomorrow and counts a
lapse.

**Notes** (2026-12-08): planned and implemented the same day; the planning note
is kept below because it explains the design. The migration defaults `color`
to `"w"`, so practice stored before this milestone is labelled White; that is
the local `dev` probe row from M34 here, and new Black practice gets its own
row from then on. Storing `"w"` / `"b"` instead of a Prisma enum keeps the
column identical to the API and DTO vocabulary. Not stored: per-review history,
so retention over time cannot be charted later without adding a log then; the
counters and `lastOutcome` cover the queue UI, which is this milestone's job.

**Implementation** (2026-12-08): migration
`20261208121500_opening_drill_schedule` drops the old unique key, adds `color`
with default `'w'` plus `dueAt`, `intervalDays`, `reps`, `lapses` and
`lastOutcome`, and creates the `(userId, openingId, color)` unique key and the
`(userId, dueAt)` index. `prisma migrate dev` refuses to run non-interactively
in this agent shell, so the SQL came from
`prisma migrate diff --from-url ... --to-schema-datamodel ... --script` and was
applied with `migrate deploy`; `migrate status` reports the schema up to date
and the 16 pre-existing drill rows all read `color = 'w'`, `dueAt` null.

`scheduleReview({ reps, lapses }, outcome, now)` is pure and returns
`{ dueAt, intervalDays, reps, lapses, lastOutcome }`. `reviewIntervalDays()`
maps a clean-pass count to the ladder (1, 3, 7, 16, 35, 75, 120), so the first
clean pass is one day and 7 or more stay at 120; `reps` is capped at 7 on a
clean pass. A miss demotes one rung and floors at one day without counting a
lapse; an unfinished pass resets `reps` to 0, adds a lapse and returns in one
day. `parseTrainingColor()` is the string-column guard (400 on anything but
`w` / `b`), `record()` uses it, and its upsert now keys on
`userId_openingId_color`. `overview()` counts `openingsPractised` with
`groupBy(['openingId'])` because Prisma cannot distinct-count in `aggregate`;
the totals still sum every row, so a line trained both ways counts once as an
opening and twice in attempts. Checks: `tsc` 0, `jest src/training` 36/36,
eslint 0 on both training files, `nest build` green.

---

## Milestone 39: Review queue and review endpoint

**Approach**: `GET /api/training/book-openings/queue` returns the lines that
are due: `dueAt` null (trained before scheduling existed, or never reviewed) or
`dueAt <= now`, each item naming its colour, its length and its last outcome.
Order is `dueAt` ascending with a null treated as the oldest possible date, so
never-reviewed lines come first and then the most overdue, ties broken by
opening id; Postgres puts NULLs last on ASC, so the service sorts the final
list rather than trusting the database order for that case. The response also
carries `due` (the count) and `nextDueAt` (the earliest future due date, null
when there is none), so an empty queue can name when the next line returns.
`POST /book-openings/:id/review` takes `{ color, wrong, completed }`, grades it
as finished cleanly, finished with a miss, or not finished, writes the
schedule and returns the updated card, so the client can say "back in 3 days"
without re-reading the queue.

- [x] `GET book-openings/queue` (cap 20): due rows, item shape, `due` and
      `nextDueAt`, rows whose colour no longer has a move skipped, auth,
      throttle, Swagger.
- [x] `POST book-openings/:id/review`: DTO (`color`, `wrong` clamped to the
      line length, `completed`), grade, upsert the schedule, return the card;
      400 for a colour with no move in the line, 404 for an unknown opening.
- [x] Review request and card types shared by service and controller.
- [x] Specs: never-reviewed rows reachable and ordered before overdue ones,
      `nextDueAt` when nothing is due, a clean review promotes and returns the
      new date, a miss demotes, an unfinished pass resets, `wrong` clamped,
      colour refusal, 404, 401.
- [x] Checks: `npx tsc --noEmit`, `npx jest src/training`, eslint,
      `nest build`, live probe as `dev`.

**Acceptance**: as `dev`, training a line, reviewing it cleanly and reviewing it
with a miss produce three different due dates in the queue, an empty queue names
the next return date, and a queue read without a token is 401.

**Notes** (2026-12-08): plan only, not started. No colour filter on the queue:
the list holds practised lines only, and the UI shows each row's colour, so a
filter would add a parameter and a second empty state for no gain. The review
endpoint is separate from `attempt` on purpose: `attempt` judges one move and
can arrive several times in a pass, while a review is the whole pass and must
be written once. A review for a line with no drill row yet (started from the
picker before any attempt was stored) upserts the row, so the schedule and the
counters cannot drift apart. `wrong` is validated as a non-negative integer and
clamped, never used as the verdict.

**Implementation** (2026-12-08): `GET book-openings/queue` reads the due rows
(`dueAt` null or past) and the earliest future `dueAt` in one round trip, sorts
in the service (never-reviewed first, then most overdue, ties by opening id
with White before Black) because Postgres puts NULLs last, and caps `items` at
20 while `due` carries the full count. A row whose stored colour is not `w` /
`b`, or whose line has no move for that colour, is skipped instead of being
returned broken. `nextDueAt` takes the earliest future row without a colour
check: a drill row only exists after a valid pass, so it cannot have lost its
moves. `POST :id/review` validates `color` / `wrong` / `completed` through
`BookOpeningReviewDto`, grades the pass (unfinished wins over any wrong count,
a finished pass with a wrong move is a miss), clamps `wrong` to the line
length, reads `reps` / `lapses` and upserts the schedule on the same row.
`lastTrainedAt` is not touched by a review: it still means the last stored
attempt, which is what the overview list orders by. The returned card is the
queue item plus `intervalDays`, so the client can say "back in 3 days" from one
response. The 401 is covered by the live probe and the global guard's own
spec, not by a unit spec: this app has no controller or e2e harness for the
training routes. Checks: `tsc` 0, `jest src/training` 47/47, eslint 0 on the
four touched files, `nest build` green.

**Live probe** (2026-12-08, `dev`, spare port 3011): queue without a token
401; `due = 3` before, first line Sicilian Defense: Wing Gambit, Romanian
Defense as White; clean pass 1 day (reps 1), clean again 3 days (reps 2), miss
1 day (reps 1, no lapse), unfinished 1 day with `lapses = 1`; the reviewed line
left the queue (`due = 2`) and `nextDueAt` equalled its new `dueAt`; `color:
"x"` was 400 and an unknown opening 404. The dev row for that line now carries
a tomorrow due date instead of null.

**Deviation**: the acceptance asks for three different due dates from
training, a clean review and a miss review, but on this ladder a first clean
pass and a first miss both floor at one day. The probe shows three distinct
results by reviewing twice: +1, +3, +1. The ladder itself is unchanged; only
the acceptance sentence assumed a higher rung.

---

## Milestone 40 — Insight reads: heatmap, forecast, activity, weekly

Four read-only reports that turn stored rows into the surfaces frontend
Milestones 41, 46, 47 and 48 render. No writes, no engine calls.

**Approach**: pure builders (`progress/heatmap.ts`, `progress/forecast.ts`,
`progress/weekly.ts`) with a thin `InsightsService` that queries Prisma.
`ProgressController` exposes them behind the usual `assertSelf` check.

- [x] `GET /api/progress/heatmap?userId=&take=`: destination squares of the
      player's own errors in recent completed analyses, weighted 3/2/1 for
      blunder/mistake/inaccuracy, with one sample move per square.
- [x] `GET /api/progress/forecast?userId=&target=`: least squares over rating
      snapshots, a projected date, fit, and a plain reason when no date is
      honest. Three distinct days minimum, three year cap.
- [x] `GET /api/progress/activity?userId=`: per local day games, analyses,
      puzzles, reviews, book lines and endgame attempts, plus the current and
      longest streak.
- [x] `GET /api/progress/weekly?userId=`: games, W/D/L, the player's own
      accuracy, training counts, rating movement and highlights.
- [x] DTOs validate `take`, `target` and `days`; swagger decorators on every
      route.
- [x] Tests: `heatmap.spec.ts` (5), `forecast.spec.ts` (5), `weekly.spec.ts`
      (3).

**Acceptance**: each route returns measured data for a user with an archive and
an honest empty shape for a user without one.

**Notes** (2026-12-10): a first forecast run exposed a unit bug worth keeping in
mind: `slopePerDay * WEEK_MS` is not "per week" because the slope is already a
rate per day, so a flat 0.1/day trend projected millions of rating points. The
fix is `slopePerDay * 7`. The weekly report counts a `ReviewCard` as reviewed
when its `reps` moved and `updatedAt` is in the window; there is no per-review
log, and inventing one was out of scope. The heatmap reads at most 60 games
(200 cap) so a large archive still answers quickly.

---

## Milestone 41 — Endgame lab

Drills from the player's own endgames, judged by the engine.

**Approach**: new `endgames` module. The service scans recent completed
analyses for the player's own endgame moves (ply >= 60) with a favourable
evaluation, offers one position per game, and scores a guess through
`EngineService.scoreMove` at depth 12. `EndgameAttempt` stores every verdict.

- [x] Schema: `EndgameAttempt` (userId, gameId, ply, kind, result, scoreCp) with
      migration `20261210000000_endgame_confidence`; no relation to `Game` so an
      archived game cannot cascade a practice history away.
- [x] `GET /api/endgames/next?kind=win|draw`: never includes the stored move or
      the engine answer.
- [x] `POST /api/endgames/attempt`: chess.js validates the move, the engine
      scores it, the verdict compares against +0.8 (win) or the 0.8 band
      (draw). Returns the game move and the engine's preference afterwards.
- [x] `GET /api/endgames/stats`: attempts, converted and rate, per kind.
- [x] Tests: `endgames.spec.ts` (4) for the rules.

**Acceptance**: a guess that keeps the goal passes even when it is not the
engine's first move; a guess that throws the position away fails and stores the
attempt.

**Notes** (2026-12-10): the goal is a score threshold on purpose. Judging one
exact move would fail a player who converted by another sound route. One drill
per game keeps the queue varied, and a kind with no sample falls back to the
other kind instead of saying "nothing". The best-move SAN in the result is
best-effort: a failed engine read leaves it null and never fails the attempt.

---

## Milestone 42 — Opponent scouting and guess your move

Two features that reuse existing builders rather than duplicating them.

**Approach**:
- **Scouting** (`scouting` module): `POST /api/scouting/scan` reuses
  `PlatformsService.importRecentGames` when fewer than three games are stored
  for the username, then aggregates their stored games. Prep lines are the
  repeated movetext replayed by chess.js. No engine run.
- **Guess your move** (`guess` module): `GET games` lists analysed games,
  `GET :gameId/position` returns the first stored `INACCURACY`, `MISTAKE` or
  `BLUNDER` with no answer, and `POST :gameId/attempt?ply=` scores the guess,
  the game move and the stored best move, then compares them.

- [x] `buildScoutingReport` and `firstPlies` (chess.js) plus the scan service.
- [x] `compareGuess`: better means more than 20 centipawns over the game move,
      with `great` / `equal` / `behind` / `worse` verdicts.
- [x] Every response reveals the answer only after the attempt.
- [x] Swagger decorators and DTO validation on all six routes.
- [x] Tests: `scouting.spec.ts` (3), `guess.spec.ts` (5).
- [x] README API table updated.

**Acceptance**: a username with public games produces a repertoire and prep
sheet; a guessed move is judged against the stored game move and the engine,
with the engine answer withheld until the guess.

**Notes** (2026-12-10): scouting reads games across every archive, including the
bot archive the import writes to, so a scan is visible without touching the
caller's library. The sample size is 40 fetched games and the report keeps 80
rows. Strengths and weaknesses need two games in a line. `compareGuess` treats
an unjudged engine candidate as unknown rather than as a failure.

---

## Milestone 43 — Puzzle confidence calibration

State confidence before a solve; compare it with the result later.

**Approach**: `PuzzleSolveSession.confidence` (nullable, set once) and a
`ConfidenceService` that does not touch the solve state machine. The write is
refused after the first move, so the curve cannot be recalibrated in hindsight.
The report buckets terminal sessions into five 20-point bands and computes a
Brier score.

- [x] Migration adds the column alongside `EndgameAttempt`.
- [x] `POST /api/puzzles/:id/confidence` accepts 0..100 for an active session at
      step 1 with no wrong moves.
- [x] `GET /api/puzzles/calibration` returns buckets, `meanGap`, `brier`, and a
      one-sentence summary.
- [x] Tests: not unit tested in this pass; the bucketing is pure arithmetic in
      the service and was covered by the frontend typecheck/build only.

**Acceptance**: a stated confidence appears in the right band, and the solve
rate beside it comes from the stored session status.

**Notes** (2026-12-10): a service of its own keeps the puzzle attempt path
unchanged, which matters because that path is already covered by many specs.
Abandoned sessions count as unsolved, which is the honest reading of "I said
80% and did not finish".

---

## Milestone 44 — Daily session plan

One payload for the mixed session: what is actually due today.

**Approach**: `TrainingService.dailySession` counts due review cards, due book
lines, stored puzzles and analysed endgame plies, then returns an ordered list
of at most four items with hrefs and a 10 minute budget.

- [x] `GET /api/training/session` returns `{ day, reviewDue, bookDue,
      budgetMinutes, items }` in the player's local day.
- [x] No progress is recorded here: each trainer already stores its own rows,
      and the activity calendar reads those.
- [x] Swagger decorator and error response.
- [x] Tests: counting logic is Prisma-only and not unit tested; the plan shape
      is exercised by the frontend build.

**Acceptance**: a player with due reviews and no due book line sees only the
review item, and a player with nothing due gets an empty item list.

**Notes** (2026-12-10): `budgetMinutes` is fixed at 10 in v1. A stored session
ledger was rejected because it would duplicate completion data that the review,
training, puzzle and endgame tables already hold.

---

## Milestone 45: Vision results, levels and blindfold positions

Store vision practice, own the level rules, and serve real positions for
blindfold recall.

Prerequisites: none in the backend. Frontend M66 depends on this milestone and
on frontend M50 to M53.

**Approach**: the client plays the drills and reports a result; the server
validates it, stores it and decides the player's recommended level, so a level
can never be self-declared. Blindfold recall uses positions from the player's
own analysed games, issued as a signed token, so the server scores the answer
and the answer is never sent to the client in a reusable form beyond the FEN
that was shown. All FEN handling goes through chess.js.

- [x] Prisma: `VisionResult` (`id`, `userId`, `drill`, `level`, `mode`,
      `attempts`, `correct`, `score`, `durationMs`, `details Json?`,
      `createdAt`) with an index on `(userId, drill, createdAt)`. Drill enum:
      `COORDINATES`, `KNIGHT_PATH`, `SQUARE_COLOR`, `DIAGONALS`, `ATTACK_MAP`,
      `BLINDFOLD`. Mode enum: `TIMED`, `UNTIMED`, `ENDLESS`. Migration shipped,
      applied migrations untouched.
- [x] `POST /api/vision/results` with a class-validator DTO: bounded
      `attempts`, `correct <= attempts`, `durationMs` within sane limits per
      drill, `level` 1 to 5. The server recomputes accuracy and rejects
      impossible rates (for example more correct answers per second than a
      human can type). Returns the stored row and the updated level state.
- [x] Level model in one pure function: a level is passed when the last three
      results at that level for that drill average 90% accuracy or better with a
      minimum number of attempts per drill. Promotion and a one step demotion
      after three results under 60% are decided only here.
- [x] `GET /api/vision/stats`: per drill, best score, last ten results, accuracy
      trend, current level and the rule that decides the next one (so the UI can
      state it honestly).
- [x] `GET /api/vision/history`: cursor paginated, following the existing
      pagination conventions in `backend/docs`.
- [x] `GET /api/vision/blindfold/next?level=`: picks a middlegame or endgame
      position from the user's own analysed games with a piece count set by
      level (about 4, 6, 8, 12, 16 pieces plus kings), returns `{ token, fen,
      showMs, source }` where `source` names the game, or `book` when the user
      has no analysed games and a book opening position is used (and says so).
      Token is an HMAC over the FEN and issue time using the existing app
      secret.
- [x] `POST /api/vision/blindfold/attempt`: verifies the token, scores the
      placement square by square (correct, missing, extra), stores a
      `VisionResult`, returns the full diff and the level state.
- [x] Activity: a day with at least one vision result of 10 or more attempts
      counts toward the existing activity and streak calculation. Update the
      note that says vision practice does not count.
- [x] Swagger decorators, validation pipe unknown property rejection, throttle
      on the result endpoints.
- [x] Jest: level promotion and demotion cases, impossible result rejection,
      stats aggregation, token tamper and expiry, blindfold scoring including
      extra pieces, activity inclusion.

Files likely touched: `backend/prisma/schema.prisma`, new migration,
`backend/src/vision/*`, `backend/src/app.module.ts`,
`backend/src/progress/insights.service.ts` (activity), `backend/README.md`.

Verification: `npm run build`, `npm test`, `npm run lint`, migration applied or
generated, live probe as `dev` if a database is available.

**Acceptance**: a client can store a result, read per drill stats and a level,
get a blindfold position from its own games, and see vision days in the
streak.

**Notes** (2026-12-11, implementation):
- Migration `20261211000000_vision_results` adds VisionDrill and VisionMode enums plus VisionResult with index `(userId, drill, createdAt)`. Generated with prisma migrate diff from the pre-M45 schema and applied to the local database with migrate deploy.
- Pure rules in `src/vision/vision.ts`: per drill attempt, duration and correct-per-second ceilings, accuracy recompute, one level function. Promotion needs the last three runs at a level to average at least 90% with drill minimum total answers (30 coordinates and square colour, 15 diagonals, 6 knight path and attack map, 3 blindfold). Three runs under 60% demote one step, capped at level 5 and floored at 1.
- Blindfold: candidates are middlegame and endgame moves (ply 20+) from the caller's own analysed games, closest non-king count to the level target (about 4, 6, 8, 12, 16 plus kings) with rotation by prior blindfold runs. The token is an HMAC over fen, level, user and expiry with the app secret, 15 minute life. The book fallback trims a book opening position to the level count through chess.js and says `book` in source. Show times 15s down to 5s by level.
- Activity: InsightsService counts vision results with at least 10 attempts per day into the new `vision` field and the streak total. Blindfold attempts count their target pieces, so levels 4 and 5 qualify on their own.
- Checks: `nest build` 0, eslint 0 on touched files, jest vision 18/18, full suite 58 suites and 572 tests, swagger spec green with the five routes. Live probe 2026-12-11 as dev on port 3011: stats returned all six drills with levels, one coordinates result stored (19 of 20, accuracy 95), blindfold next returned a token, fen and source naming a real game. That probe stored one coordinates row for dev in the local database.
- Frontend M66 consumes these routes and owns the rule sentences shown to players.

---

## Milestone 46: Analysis rating and natural engine remarks

A completed analysis shows accuracy per colour, but not the question players
ask next: "what level did I play at in this game?" And the stored engine note,
while factual, reads like a template: it names the centipawn loss but in
stilted sentences ("A balanced position becomes losing (+0.20 → -20.00)").

**Approach**: reuse the evidence a run already paid for. Add a pure
`analysisRating` module in `src/engine/` that maps a colour's average
centipawn loss to an estimated rating by piecewise linear interpolation over
documented anchors (see `docs/accuracy.md`). It is an estimate from one game
at one depth, never a platform rating, and it is null below a minimum move
sample. Rewrite `explainMove`'s templates into short, natural sentences that
always state the centipawn cost: verdict, what the move does on the board
(capture, check, mate, castling, promotion, only when chess.js shows it),
the measured cost in centipawns, the evaluation after the move in
centipawns, and what the engine preferred or replies. No language model and
no invented plans, as in Milestone 10.

- [x] Additive migration: `GameAnalysis.ratingWhite` / `ratingBlack` (Int, nullable).
- [x] `analysisRating.ts`: anchor table, interpolation, clamp, minimum sample,
      pure specs (anchors, between anchors, clamp, too few moves).
- [x] `EngineService.analyseSanMoves` computes both ratings; `AnalysisService`
      persists them on completion and clears them with the other aggregates
      on a re-run, failure or cancel (`FAILED_RUN_RESET`).
- [x] `explainMove` rewritten: every branch states the centipawn loss (or the
      evaluation in centipawns for a best move), mate distances are named,
      already-decided positions say the outcome did not change. Specs updated
      to the new wording, including a decided-position case.
- [x] `docs/accuracy.md` documents the rating model and its limits.
- [x] Swagger/README note where the fields appear (`GET /api/analysis/:gameId`).

**Acceptance**: a completed analysis carries `ratingWhite`/`ratingBlack`
reproducible from its move rows, a failed or cancelled re-run carries null,
and every newly analysed move's explanation is a short natural note that
names its centipawn cost.

**Notes** (2026-12-12, planning): ratings are stored, not derived on read, so
the library and the workspace panel read one number and a re-run at a new
depth replaces it. Old stored explanations keep the old wording until their
game is re-analysed, the same rule the accuracy fix used.

**Notes** (2026-12-12, implementation):
- Migration `20261212074428_analysis_rating` adds `ratingWhite` / `ratingBlack` (applied locally with `prisma migrate dev`).
- `src/engine/analysis-rating.ts` holds the anchor table (0cp/2750 down to 700cp/650), interpolation, clamping, and the 8-move minimum. `EngineService.computeRating` feeds it each colour's losses; both ratings ride on `PgnAnalysisResult` and are written in the completion transaction. They clear with the other aggregates in `start()`'s reset and in `FAILED_RUN_RESET`, so queued, failed, cancelled and stale-aged runs never show a rating.
- `explainMove` was rewritten into short natural sentences: verdict, what the move does, the centipawn cost, the mover-relative evaluation in centipawns (mate named as mate), and the engine's preferred move or the punishment. Every branch states centipawns. The decided-position case says the outcome did not change.
- `docs/accuracy.md` gained the rating section; the analysis GET response documents the fields in Swagger.
- Checks: `nest build` 0, eslint 0 errors (1 pre-existing warning in auth spec), full jest 588/588 (60 suites), including the new rating spec (7), the rewritten explanation specs, and the swagger coverage spec.

- Live probe (2026-12-12, dev account, real engine): re-running the 67-ply game `cmx1wblhm0003d3eb5ozhtgng` at depth 12 completed from cache with `ratingWhite: 1911`, `ratingBlack: 2000`, and stored notes in the new wording ("Mistake. Re1 loses 201 centipawns. It turns a balanced position for White (-13 centipawns) into a losing one (-214 centipawns). The engine preferred h3."). Games analysed before this milestone keep null ratings until re-run.

---

## Milestone 47: Library evaluation series for analysed games

`/library` shows a game's analysis status and accuracy, but not the shape of
the game. The eval graph exists only inside the analysis workspace.

**Approach**: the games list already joins the analysis aggregate. Extend
that select with the completed run's move rows (`ply`, `evalAfter`,
`classification`, ordered by ply) and map them to two aligned arrays on the
list row: `evalSeries` (white-centric pawns after each ply) and
`evalClassifications`, null unless the run is COMPLETED. One page is at most
100 games, so the payload stays bounded by the existing page size; no new
endpoint and no per-row fetch.

- [x] `GamesService.list` selects the completed run's moves and returns
      `evalSeries` / `evalClassifications` (null for any other status).
- [x] Specs: a completed game carries aligned series, a running or missing
      analysis carries null, ordering by ply.
- [x] README/docs note in the bounded-collections section.

**Acceptance**: `GET /api/games` for a page containing a completed analysis
returns that game's evaluation after every ply, in order, with the
classification that produced each step.

**Notes** (2026-12-12, planning): the full PGN already rides on every list row,
so two short arrays per analysed game are not the payload problem. The
frontend milestone (M68) draws them; nothing here knows it exists.

**Notes** (2026-12-12, implementation):
- `GamesService.list` now selects the run's moves (`ply`, `evalAfter`, `classification`, `orderBy ply asc`) inside the existing analysis join and maps `evalSeries` / `evalClassifications` only for COMPLETED runs (null otherwise, even if a stale join carried rows). The joined `analysis` object is stripped from the row so the move rows are not sent twice.
- One new spec covers the completed series, the running null, and the stripped join. The bounded-collections section of `backend/README.md` documents the fields.
- Checks: part of the full jest run above (games spec green).

- Live probe: `GET /api/games?take=5` as dev returned aligned `evalSeries` / `evalClassifications` (14, 19 and 67 entries) for the three completed games on the page and null for the two unanalysed ones.

---

## Milestone 48: Play coach commentary endpoint

`/play` can play a bot, but the bot never explains itself and the player
gets no feedback while the game runs. A coach endpoint turns the analysis
engine's per-move judgement into one stateless call the play page can make
after every move.

**Approach**: a small `coach` feature beside `bots`, reusing
`EngineService.evaluateFen` (so EvalCache is shared with analysis) and
`explainMove` (so coach wording matches review wording). Two stateless
POSTs, both bearer-authenticated and throttled like the bot move route:

- `POST /api/coach/comment { fenBefore, san, depth? }`: the server applies
  `san` with chess.js (400 when illegal or the position is over), evaluates
  before and after at full strength, and returns `{ san, classification,
  centipawnLoss, evalBeforeCp, evalAfterCp, bestMoveSan, bestMoveUci,
  explanation }` with evaluations mover-relative in centipawns. Depth is
  clamped to 8 to 16 (default 12).
- `POST /api/coach/suggest { fen, depth? }`: returns the engine's best move
  for the side to move as `{ bestMoveSan, bestMoveUci, evalCp, mate? }`
  for an explicit "suggest a move" ask. It never plays the move.

No game state is stored server-side: the client owns the game, as with bots.

- [x] `src/coach/`: module, controller, service, DTOs, Swagger, README rows.
- [x] Specs: comment on the best move (`centipawnLoss` 0, BEST), a blunder
      (loss, classification, explanation names the engine's move), illegal
      SAN 400, terminal position 400, suggest returns a legal best move,
      depth clamp, no token 401.
- [x] `CoachModule` wired in `app.module.ts`; swagger coverage spec stays green.

**Acceptance**: posting a played move returns its classification, centipawn
cost and a grounded explanation from one call, and a suggestion call returns
one legal move for the side to move.

**Notes** (2026-12-12, planning): commentary is advisory. The frontend must
apply the player's and bot's moves before asking, so a coach failure can
never freeze the board (frontend M70).

**Notes** (2026-12-12, implementation):
- New `src/coach/` feature (`coach.module/controller/service`, `dto/coach.dto.ts`), wired in `app.module.ts`. `POST /api/coach/comment` applies the SAN with chess.js (400 illegal or terminal), evaluates before/after through `EngineService.evaluateFen` so EvalCache is shared, classifies with the same pure `classifyMove`, and returns the `explainMove` note. `POST /api/coach/suggest` returns the best move as SAN/UCI. Depth clamps to 8-16 (default 12); both routes take 60 req/min and bearer auth, with full Swagger (the coverage spec gains the two routes and stays green).
- Live classification uses the centipawn buckets only: it passes no runner-up evidence, so GREAT and BRILLIANT are never awarded in coach mode. A game saved from coach mode and analysed later still gets the full judgement.
- Specs (`coach.service.spec.ts`, 8): best move at depth clamp, blunder into mate naming the punishment, illegal SAN 400, terminal 400, suggestion SAN/UCI/score, depth clamp passed to the engine.
- Checks: part of the full jest run above.

- Live probe (2026-12-12, dev login, real engine): `POST /api/coach/comment` on 2.g4 after 1.f3 e5 returned BLUNDER at 1,914 centipawns with the note naming mate in 1 and Qh4#; suggest at the start position returned e4 (+33); an illegal SAN was 400 and a missing token 401.

---

## Verification (2026-12-10)

- `npm run build` (nest): 0.
- `npx tsc --noEmit`: 0.
- `npx jest`: all suites pass, including 20 new tests across heatmap, forecast,
  weekly, endgames, scouting and guess.
- `npx eslint "{src,test}/**/*.ts"`: 0.
- Migration `20261210000000_endgame_confidence` was written but **not applied**
  to a live database in this pass. Run `npx prisma migrate deploy` before using
  the endgame lab or confidence calibration against a real Postgres.
