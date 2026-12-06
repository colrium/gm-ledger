# GML: Grand Master Ledger

A chess analysis and coaching platform that connects **chess.com** and
**Lichess**, imports your games, runs **Stockfish** over them, and turns the
results into a personal training loop: what you lose to, why it costs games,
and what to practise next.

The product is built around practical coaching questions (why do I lose, what
should I drill, am I actually improving) rather than a raw data dump.

## Screenshots

| Dashboard | Analysis workspace |
| --- | --- |
| ![Dashboard: training plan, session setup, review queue and active goals](screenshots/1.png) | ![Analysis workspace: board, eval bar, eval graph, move list, engine note and best-move arrow](screenshots/2.png) |

| Library | Repertoire |
| --- | --- |
| ![Library: paginated game table with filters, analysis badges and row selection](screenshots/3.png) | ![Repertoire: repeated opening deviations and opening nodes with win rates](screenshots/4.png) |

| Play vs bot | Puzzles |
| --- | --- |
| ![Play against a bot: opponent panel, board, position and move list](screenshots/5.png) | ![Puzzle trainer: server-judged tactics with theme chips, timer, streak and rating](screenshots/6.png) |

| Puzzle solution | Review |
| --- | --- |
| ![Solved puzzle: server solution line, elapsed time, hints and rating change](screenshots/7.png) | ![Review: spaced repetition card built from your own analysed blunders](screenshots/8.png) |

| Training | Settings |
| --- | --- |
| ![Training: book opening drill with colour choice, progress and practice stats](screenshots/9.png) | ![Settings: platform connections, bot archives, auto-resync and move sounds](screenshots/10.png) |

## Features

### Import and game library

- Connect a **chess.com** or **Lichess** account by username. The first sync
  walks the whole public archive, later syncs are incremental.
- Lichess OAuth tokens are supported for private games and are never echoed
  back to the browser.
- Results are stored from the linked account's perspective, with ratings,
  time class, opening name and end reason.
- The library is one user-scoped cursor stream across every linked account,
  with server-side filtering (platform, time class, result, opening, date
  range), sorting, pagination and row selection.
- Optional **auto-resync** keeps the library current when you open it.
- Bulk "Analyse recent" queues analysis for the unanalysed games on the page.

### Analysis workspace

- Paste a PGN, upload a file, or open a stored game at `/analyze?gameId=`.
- Whole-game analysis runs as a queued background job, at depth 16, with
  progress streamed over Socket.IO and polling as a fallback.
- Per-move output: centipawn loss, classification (best, excellent, good,
  inaccuracy, mistake, blunder, great, brilliant), the engine's best move, the
  principal variation and a plain-language engine note.
- Eval bar and eval graph, best-move arrow, key moments list, previous and
  next mistake navigation, playback controls and keyboard stepping.
- Live cancellation, re-runs, and an eval cache keyed by FEN, depth and engine
  version.
- Stored analysis hydrates the whole workspace, so stepping through a reviewed
  game does not call the engine again.

### Coaching and progress

- Weakness profile from your own analysed games: blunder-square clusters, weak
  phases, weak openings, low accuracy, time trouble and tilt.
- Every weakness carries the measured evidence, why it costs games, one
  concrete practice step and a themed puzzle drill.
- Today's training plan on the dashboard: due review cards, the top weakness
  and its drill.
- Progress panels: rating timeline, accuracy by phase, clock usage, rating by
  time class, best hours to play, opening win rates, puzzle rating trend and
  recent swings.
- Coaching goals backed by the server, seeded from detected weaknesses.
- Daily progress snapshots bucketed by your local timezone.

### Practice

- **Puzzles**: server-judged tactics from the Lichess puzzle set. The server
  owns a solve session, the timer, wrong-move counts and progressive hints
  (idea, source square, destination square). A wrong move never advances the
  board.
- **Review**: spaced repetition (SM-2) over your own mistakes and blunders,
  plus repertoire deviations. Cards show their source game, interval and
  lapses, and the engine line only appears after you answer.
- **Repertoire**: what you actually play, your win rate per opening node, and
  the first costly deviation repeated in three or more games, with a
  replacement move to train.
- **Training**: book opening drills over 3,865 Lichess opening lines. Only your
  colour is playable, the opponent replies from the book, and a wrong move
  reveals the book move without moving the piece.

### Play

- Hotseat board at `/play`.
- Play four labelled Stockfish bots (learner, club player, club competitor,
  advanced) with real `UCI_Elo` limits, plus a little randomness so games are
  not identical.
- Build a **profile bot** from any public username: it imports and analyses
  the player's recent games, copies their opening choices and their measured
  centipawn-loss distribution, then plays at their rating.
- Finished games can be saved and opened in the analysis workspace.

### Accounts and administration

- Username and password accounts with scrypt hashes and versioned bearer
  tokens. A password change or recovery ends older sessions.
- Password recovery codes that do not depend on email.
- Optional TOTP two-factor with one-time recovery codes.
- Login throttling and per-username lockout.
- Admin section: user search and filters, stats, role changes, disable with a
  reason, reversible archive and restore, audit trail, invite-only
  registration, and an optional two-factor requirement for admins.

## Architecture

```
                 +---------------------------+
                 |   Next.js frontend :3000  |
                 |  App Router, React 19     |
                 |  chess.js, Zustand, MDI   |
                 +------------+--------------+
                              |
              HTTP (REST)     |     Socket.IO (progress)
                              v
                 +---------------------------+
                 |   NestJS API :3001        |
                 |  auth, games, platforms,  |
                 |  analysis, progress,      |
                 |  puzzles, review, bots,   |
                 |  repertoire, training,    |
                 |  admin                    |
                 +------+-------------+------+
                        |             |
                        v             v
                 +------------+  +-----------+
                 | PostgreSQL |  | Stockfish |
                 |  (Prisma)  |  | UCI pool  |
                 +------------+  +-----------+
```

### Frontend (`frontend/`)

- Next.js 16 App Router with route groups: `app/(auth)` for `/login`,
  `/signup` and `/forgot-password`, `app/(app)` for everything else. The app
  layout redirects a signed-out visitor to `/login?next=<path>`.
- `app/core/ChessGameContext.tsx` owns the single `chess.js` `Chess` instance
  for interactive play. All legality, FEN and PGN handling comes from
  chess.js.
- `app/components/Chessboard/` renders the board from a FEN, including the
  controlled `position` mode used by analysis, puzzles, review and training.
- `app/components/ui/` holds shared primitives, including a domain-agnostic
  TanStack `DataTable`.
- Zustand stores hold session, account, analysis and library state. Socket.IO
  client events carry the bearer token on the handshake.
- Board pieces use the `GLM-Piece-Icons-Default` icon font; every other icon
  is an `@mdi/js` path rendered with `@mdi/react`.

### Backend (`backend/`)

| Module | Responsibility |
| --- | --- |
| `prisma` | Global Prisma client service |
| `engine` | Stockfish worker pool, evaluation service, Socket.IO gateway |
| `openings` | Opening detection and the book opening catalog |
| `games` | PGN-validated game storage and paginated retrieval |
| `analysis` | Queued whole-game analysis and persistence |
| `progress` | Snapshots, coaching, weaknesses and dashboard aggregates |
| `platforms` | chess.com and Lichess adapters, linking and sync |
| `puzzles` | Lichess puzzle import, solve sessions, hints and stats |
| `review` | Review cards and SM-2 scheduling from your own mistakes |
| `repertoire` | Opening nodes and repeated deviations from your own games |
| `bots` | Static bots and generated `profile:<username>` opponents |
| `training` | Server-judged book opening drills |
| `admin` | User management, stats, invites and audit trail |

Key backend rules:

- `chess.js` is the only chess-rules engine. PGN, FEN, legality and SAN all
  come from it.
- Every Stockfish call goes through `StockfishService` and its bounded worker
  pool. Play-mode options (`UCI_LimitStrength`, MultiPV) are reset after each
  job so a bot game can never weaken a later analysis.
- Every external input is validated by a `class-validator` DTO, and the global
  validation pipe forbids unknown properties.
- Prisma schema changes ship with a migration. Applied migrations are never
  edited.

### Data flow

1. **Import**: `POST /api/platforms/link` and `/sync` store normalized games
   under a `PlatformAccount`.
2. **Analyse**: `POST /api/analysis/:gameId/run` returns `202` and enqueues a
   job. The engine writes `GameAnalysis` and one `MoveAnalysis` row per ply,
   including the classification, best move, PV and engine note.
3. **Aggregate**: a completed analysis and an import both refresh daily
   `ProgressSnapshot` rows, which feed the charts and the coaching report.
4. **Coach**: `GET /api/progress/coaching` and
   `GET /api/progress/dashboard` turn the archive into weaknesses, suggestions
   and dashboard panels.
5. **Practise**: completed analysis creates `ReviewCard` rows, the repertoire
   build creates more, and puzzles and book openings are drilled against
   server-owned solutions.

### Data model

`User` -> `PlatformAccount` -> `Game` (PGN) -> `GameAnalysis` -> `MoveAnalysis`.
Alongside it: `ProgressSnapshot`, `CoachingGoal`, `Opening`, `OpeningDrill`,
`Puzzle` and `PuzzleSolveSession`, `ReviewCard`, `RepertoireNode`,
`PlayerProfile`, `AdminAudit`, `Invite`, and the 2FA and recovery tables.

## Repository layout

| Path | What it is |
| --- | --- |
| `frontend/` | Next.js App Router web app: board, analysis, library, coaching, practice |
| `backend/` | NestJS API: imports, Stockfish analysis, progress, practice, admin |
| `screenshots/` | Product screenshots used in this README |
| `DESIGN.md`, `PRODUCT.md` | Design and product notes |

Each app has its own `AGENTS.md`, `README.md`, `docs/plan.md` (ordered
milestones) and `docs/instructions.md` (standing agent instructions).

## Setup

### Prerequisites

- **Node.js 22 or newer** (Node 18 breaks Vitest 5 and the Nest scheduler).
- **PostgreSQL 16**, either via Docker or a local install.
- **Stockfish** for analysis, puzzles, bots and review. `npm run engine:install`
  downloads the pinned 17.1 build with a checksum and installs it to
  `~/.local/bin/stockfish`.
- `curl` and `sha256sum` for the engine installer. `zstd` is only needed if
  you import the Lichess puzzle CSV yourself.

### 1. Backend

```bash
cd backend
cp .env.example .env
docker compose up -d          # PostgreSQL on :5432
npm install
npx prisma migrate dev        # create the schema
npm run engine:install        # pinned Stockfish, then set STOCKFISH_PATH
npm run start:dev             # http://localhost:3001/api
```

Verify the API and engine:

```bash
curl http://localhost:3001/api/health
# { "status": "ok", "database": "up", "engine": "up", ... }
```

Optional data loads:

```bash
npm run puzzles:import        # Lichess puzzle slice, rating 1000-1800
npm run openings:import -- --seed   # 3,865 book opening lines
```

Seed logins after `prisma db seed`: `dev` / `dev-password` and
`admin` / `admin-password`.

### 2. Frontend

```bash
cd frontend
npm install
npm run dev                   # http://localhost:3000
```

Point the app at the API with `NEXT_PUBLIC_BACKEND_URL` in
`frontend/.env.local` (defaults to `http://localhost:3001`). Add
`http://localhost:3000` to the backend's `CORS_ORIGIN` or the app reports the
API as offline.

If the repo lives on a FUSE-mounted drive where Turbopack fails, use
`npm run dev:webpack`.

### Docker

The backend image serves both environments:

```bash
# Development: Postgres on 5433, API with hot reload
docker compose -f docker-compose.dev.yml up --build

# Production: one-shot migrator, then the API
docker compose -f docker-compose.prod.yml up -d --build
```

### Key environment variables

| Variable | App | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_BACKEND_URL` | frontend | API and WebSocket base URL |
| `DATABASE_URL` | backend | Prisma connection string |
| `PORT` | backend | API port (default `3001`) |
| `CORS_ORIGIN` | backend | Comma-separated allowed browser origins |
| `STOCKFISH_PATH` | backend | Path to the Stockfish binary |
| `ENGINE_POOL_SIZE`, `ENGINE_DEPTH`, `ENGINE_THREADS` | backend | Engine pool and search defaults |
| `APP_SECRET` | backend | HMAC secret for login tokens |
| `REGISTRATION_MODE` | backend | `open` or `invite` |
| `TOTP_SECRET_KEY`, `ADMIN_MFA_REQUIRED` | backend | Two-factor encryption key and admin policy |
| `EVAL_CACHE_TTL_DAYS` | backend | Eval cache retention (default 90) |

The full list lives in `backend/.env.example`.

## Testing

```bash
# Frontend
cd frontend
npm run lint
npm test            # Vitest + React Testing Library
npm run test:e2e    # Playwright smoke suite
npm run build

# Backend
cd backend
npm run lint
npm test            # Jest unit and integration specs
npm run build
```

Unit tests mock PostgreSQL and Stockfish. Integration specs that need a real
database or engine are skipped when the dependency is absent, and CI installs
the pinned Stockfish so the analysis spec runs there.

## Documentation

- `backend/README.md`: API surface, auth, pagination, puzzles, bots, review.
- `backend/docs/`: accuracy model, pagination audit, load notes, backup
  runbook.
- `frontend/README.md`: frontend stack, board internals and scripts.
- `frontend/docs/plan.md`, `backend/docs/plan.md`: milestone history with
  implementation notes and known gaps.
