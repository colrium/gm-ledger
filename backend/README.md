# GML Backend

NestJS API for **GML — Grand Master Ledger**. Imports games from chess.com and
Lichess, runs Stockfish analysis, stores per-move evaluations, and serves
progress/coaching data to the frontend.

## Stack

- NestJS 11 + TypeScript
- Prisma ORM + PostgreSQL 16
- Socket.IO (analysis progress streaming)
- Stockfish (UCI subprocess pool)
- chess.js (PGN/FEN parsing & validation)
- Swagger at `/api/docs`

## Setup

```bash
# 1. Postgres
docker compose up -d

# 2. Env
cp .env.example .env

# 3. Deps + schema
npm install
npx prisma migrate dev

# 4. Stockfish (pinned 17.1, checksum-verified, no root needed)
npm run engine:install       # -> ~/.local/bin/stockfish, smoke-tested over UCI
# then set STOCKFISH_PATH in .env to the path the script prints
# (macOS: brew install stockfish; non-AVX2 x86-64: see the script header)

# 5. Run
npm run start:dev            # http://localhost:3001/api
```

## Environment

| Variable         | Purpose                              | Default                    |
| ---------------- | ------------------------------------ | -------------------------- |
| `DATABASE_URL`   | Prisma connection string             | `postgresql://gml:gml@localhost:5432/gml` |
| `PORT`           | HTTP port                            | `3001`                     |
| `CORS_ORIGIN`    | Comma-separated allowed origins      | `http://localhost:3000`    |
| `STOCKFISH_PATH` | Path to the stockfish binary         | `stockfish` (on PATH)      |
| `ENGINE_DEPTH`   | Default analysis depth               | `18`                       |
| `ENGINE_HASH_MB` | Engine hash table size               | `256`                      |
| `ENGINE_THREADS` | Engine threads per worker            | `2`                        |
| `ENGINE_POOL_SIZE` | Number of Stockfish workers        | `2`                        |
| `ALLOW_VARIANTS` | Import non-standard variants (Chess960, …) | `false`            |
| `APP_SECRET`   | HMAC secret for login tokens (required in prod) | `dev-secret-change-me` |
| `AUTH_TOKEN_TTL_HOURS` | Login token lifetime (hours) | `720`                    |
| `THROTTLE_TTL_MS` / `THROTTLE_LIMIT` | Default rate-limit window/limit | `60000` / `120` |
| `THROTTLE_STRICT_LIMIT` | Limit for import/analysis endpoints | `10`              |

## Auth

Accounts have a **username** and password. `POST /api/auth/register
{ username, password, email? }` creates one and returns a bearer token;
`POST /api/auth/login { username, password }` signs in. Passwords are stored
as salted scrypt hashes (`User.passwordHash`), never in plain text. All
endpoints except `GET /api/health`, `GET /api/engine/health`,
`GET /api/openings*`, and `/api/auth/*` require
`Authorization: Bearer <token>`, and user-scoped resources (`userId`,
account-owned games) are restricted to the token owner. Import/analysis
endpoints are additionally throttled to 10 req/min (120/min default).

The seed creates `dev` / `dev-password`.

## Production

```bash
cp .env.example .env   # set APP_SECRET + POSTGRES_PASSWORD
docker compose -f docker-compose.prod.yml up -d --build
curl http://localhost:3001/api/health
```

See `docs/backup-restore.md` (Postgres runbook) and `docs/load-sanity.md`
(concurrency notes).

## API surface (v0.2)

Interactive reference with request/response schemas and auth: `/api/docs`
(Swagger UI, served by the API itself).

| Method | Route                     | Purpose                                  |
| ------ | ------------------------- | ---------------------------------------- |
| POST   | `/api/auth/register`      | Create an account → bearer token         |
| POST   | `/api/auth/login`         | Username + password → bearer token       |
| GET    | `/api/health`             | DB + engine health probe                 |
| GET    | `/api/engine/health`      | Engine module health check               |
| POST   | `/api/engine/evaluate`    | Evaluate a FEN `{ fen, depth? }`         |
| GET    | `/api/openings`           | List known opening lines                 |
| GET    | `/api/openings/search`    | Search openings by name/ECO              |
| GET    | `/api/openings/detect`    | Detect opening from SAN move list        |
| GET    | `/api/games`              | List games (cursor page + filters)       |
| POST   | `/api/games`              | Store a game (validated PGN)             |
| GET    | `/api/games/:id`          | Game detail incl. account + analysis     |
| DELETE | `/api/games/:id`          | Delete a game                            |
| POST   | `/api/analysis/:gameId/run` | Run (or re-run) Stockfish analysis     |
| GET    | `/api/analysis/:gameId`   | Analysis result incl. per-move data      |
| GET    | `/api/progress/timeline`  | Progress snapshots for charts            |
| GET    | `/api/progress/summary`   | Aggregate stats over a window            |
| GET    | `/api/progress/patterns`  | Blunder squares, phase profile, openings |
| GET    | `/api/progress/suggestions` | Prioritized coaching suggestions       |
| POST   | `/api/progress/snapshot`  | Record today's snapshot now              |
| GET    | `/api/goals`              | List coaching goals                      |
| POST   | `/api/goals`              | Create a coaching goal                   |
| PATCH  | `/api/goals/:id`          | Update a coaching goal                   |
| DELETE | `/api/goals/:id`          | Delete a coaching goal                   |
| GET    | `/api/platforms`          | List linked accounts (with game counts)  |
| DELETE | `/api/platforms/:id`      | Unlink an account and its imported games |
| POST   | `/api/platforms/link`     | Link a chess.com/Lichess account         |
| POST   | `/api/platforms/sync`     | Import recent games from a platform      |
| POST   | `/api/platforms/token`    | Store a Lichess OAuth token (private games) |
| DELETE | `/api/platforms/token`    | Remove the stored platform token         |
| GET    | `/api/puzzles/next`       | Next unsolved puzzle (theme/rating filters) |
| POST   | `/api/puzzles/:id/attempt` | Judge a move against the stored solution |
| GET    | `/api/puzzles/stats`      | Solved count, streak, rating, themes     |

## Puzzles

```bash
# ~310 MB compressed download, streamed through zstd; stops after --limit rows
npm run puzzles:import                       # 20k rows, rating 1000–1800
npm run puzzles:import -- --file /tmp/lichess_db_puzzle.csv.zst --limit 5000
```

Data: [Lichess puzzle DB](https://database.lichess.org/#puzzles) (CC0). The
file is never committed. `Puzzle.fen` is the position *before* the opponent's
setup move; `Puzzle.moves` is the full UCI line, so the player's first move is
index 1. `POST /api/puzzles/:id/attempt` replays that line with chess.js — a
wrong move is never accepted, and only wrong moves plus the final solve are
persisted. The user's `puzzleRating` moves on a solve only (win-only Elo, K=32).

WebSocket namespace `/engine`:

- client emits `analyze:request` `{ pgn, depth? }`
- server emits `analyze:progress` `{ done, total }`, `analyze:complete`, `analyze:error`

## Data model (Prisma)

`User` → `PlatformAccount` (chess.com/Lichess username) → `Game` (PGN) →
`GameAnalysis` → `MoveAnalysis` (per-ply eval, centipawn loss, classification).
`ProgressSnapshot` stores daily aggregates; `CoachingGoal` tracks improvement
goals; `Opening` caches opening lines. `Puzzle` holds an imported Lichess
puzzle and `PuzzleAttempt` one judged attempt (wrong move or solve).

## Modules

| Module      | Responsibility                                        |
| ----------- | ----------------------------------------------------- |
| `prisma`    | Global Prisma client service                          |
| `engine`    | Stockfish pool, evaluation service, WS gateway        |
| `openings`  | Opening detection from SAN history                    |
| `games`     | Game storage & retrieval                              |
| `analysis`  | Orchestrates engine over a game and persists results  |
| `progress`  | Snapshots & aggregates for improvement tracking       |
| `platforms` | chess.com/Lichess adapters and game import            |
