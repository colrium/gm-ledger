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
| `CORS_ORIGIN`    | Comma-separated allowed origins      | `http://localhost:3000,http://127.0.0.1:3000` |
| `STOCKFISH_PATH` | Path to the stockfish binary         | `stockfish` (on PATH)      |
| `ENGINE_DEPTH`   | Default analysis depth               | `18`                       |
| `ENGINE_HASH_MB` | Engine hash table size               | `256`                      |
| `ENGINE_THREADS` | Engine threads per worker            | `2`                        |
| `ENGINE_POOL_SIZE` | Number of Stockfish workers        | `2`                        |
| `ALLOW_VARIANTS` | Import non-standard variants (Chess960, …) | `false`            |
| `DELETED_USER_TTL_DAYS` | Days an archived user is kept before purging | `30`              |
| `APP_SECRET`   | HMAC secret for login tokens (required in prod) | `dev-secret-change-me` |
| `AUTH_TOKEN_TTL_HOURS` | Login token lifetime (hours) | `720`                    |
| `THROTTLE_TTL_MS` / `THROTTLE_LIMIT` | Default rate-limit window/limit | `60000` / `120` |
| `THROTTLE_STRICT_LIMIT` | Limit for import/analysis endpoints | `10`              |
| `REGISTRATION_MODE` | `open`, or `invite` to require an admin-issued code | `open` |
| `TOTP_SECRET_KEY` | AES-256-GCM key for stored 2FA secrets (required to enroll) | — |
| `ADMIN_MFA_REQUIRED` | Refuse `/api/admin/*` for admins without 2FA | `false` |
| `SEED_ADMIN_PASSWORD` | `admin` password for the seed (min 8 characters); replaces a default hash, and production skips the account when unset | `admin-password` in dev only |
| `SEED_DEV_PASSWORD` | `dev` password for the seed (min 8 characters); replaces a default hash, and production disables the account when unset | `dev-password` in dev only |

## Auth

Accounts have a **username** and password. `POST /api/auth/register
{ username, password, email? }` creates one and returns a bearer token;
`POST /api/auth/login { username, password }` signs in. Passwords are stored
as salted scrypt hashes (`User.passwordHash`), never in plain text. `User.role`
is `USER` or `ADMIN`: the seed creates `admin` (`admin-password` in dev, `SEED_ADMIN_PASSWORD` in production), and only an
`ADMIN` may call `/api/admin/*` (a plain `USER` gets `403 Admins only.`).
`User.disabled` locks an account without deleting it: the password is still
checked first, then login answers `403`, and an old token answers `403` until
an admin re-enables the account. An admin cannot change their own role,
disable or archive themselves, and the last active admin cannot be demoted,
disabled or archived (`400 Keep at least one active admin.`).
`DELETE /api/admin/users/:id?confirm=<username or email>` archives instead
of deleting: the row and its games stay, login, the guard and the socket
refuse it (`403 This account has been deleted.`), the default user list
hides it, and `POST /api/admin/users/:id/restore` undoes it. A nightly 5am
job hard-deletes archives older than `DELETED_USER_TTL_DAYS` (30 days),
also available on demand with `npm run users:purge`; a missing or wrong
`confirm` is a `400 Type the username to confirm.` All
endpoints except `GET /api/health`, `GET /api/engine/health`,
`GET /api/openings*`, `POST /api/auth/register`, `POST /api/auth/login` and
`POST /api/auth/recover` require `Authorization: Bearer <token>`, and
user-scoped resources (`userId`, account-owned games) are restricted to the
token owner. Import/analysis endpoints are additionally throttled to
10 req/min (120/min default).

With `REGISTRATION_MODE=invite`, `POST /api/auth/register` needs an
`invite` code and answers `400 This server is invite only.` without one,
or `400 That invite code is invalid or already used.` for a used or unknown
one. Admins issue codes with `POST /api/admin/invites { note? }`, page them
with `GET /api/admin/invites` and revoke an unused one with
`DELETE /api/admin/invites/:id`; the claim and the account create share a
transaction, so two parallel registrations with one code create one account.
The default mode is `open`, where the field is ignored.

Two-factor is opt-in TOTP (RFC 6238, SHA1, 6 digits, 30s).
`POST /api/auth/2fa/start` returns a base32 `secret` and `otpauthUrl` once;
`POST /api/auth/2fa/confirm { code }` turns it on and returns ten
single-use `recoveryCodes` once; `POST /api/auth/2fa/disable { password,
code }` turns it off with the password plus a TOTP or recovery code. Once
enrolled, `POST /api/auth/login` answers `201 { mfaRequired: true,
challengeToken }` instead of a session, and
`POST /api/auth/login/totp { challengeToken, code }` completes it with a
TOTP or recovery code. A challenge is five minutes and single use, and a
wrong code burns it: start the login again. A TOTP code cannot be replayed
in the same 30-second step, and a recovery code works once. The stored
secret is AES-256-GCM encrypted under `TOTP_SECRET_KEY` (32 bytes as hex
or base64) and never returned again. With `ADMIN_MFA_REQUIRED=true`, an
admin who has not enrolled gets `403 Set up two-factor authentication
first.` on `/api/admin/*`, while login still works so they can enroll.

`PATCH /api/auth/timezone { timezone }` stores the browser's IANA zone (for
example `Africa/Nairobi`); a name `Intl` does not recognise is a `400`. The
frontend sends it once per signed-in session, and daily snapshots and tilt
hours use it. `UTC` is the default when the browser reports nothing.

Tokens are `gml.<userId>.<version>.<expiry>.<signature>`. The version is
`User.tokenVersion`, checked against the row on every request and every socket
handshake, so a password change or a recovery ends all older sessions without
a session table.

`PATCH /api/auth/profile { name?, email? }` corrects the display name or the
email (the username is the login handle and is not editable); a taken email is
a `409`. `PATCH /api/auth/password { currentPassword, newPassword }` checks the
current password, stores the new hash, bumps the version and returns a fresh
session, so the caller stays signed in while every other device does not.

Account recovery does not depend on email. `POST /api/auth/recovery-code`
(signed in) returns a 10-character code once, valid for 30 minutes and stored
only as a SHA-256 hash; issuing another code burns the previous unused one.
`POST /api/auth/recover { username, code, newPassword }` is public, claims the
code atomically, sets the new password, bumps the version and signs the caller
in. An unknown username, a wrong code, an expired code and a used code all
answer the same `401`, so the route does not reveal which accounts exist.

Sign-in is also locked per submitted username: five wrong passwords or
recovery codes refuse the username with `429 Too many attempts. Try again
in N minutes.` before the hash check, doubling from 30 seconds up to 15
minutes. A correct password clears the counter, and an unknown username
locks exactly like a real one, so the lockout does not reveal which
accounts exist. A nightly 4am job deletes rows untouched for 30 days.
Login, register and recovery are capped at 10 requests per minute per
route, in addition to the global limit.

The seed creates `dev`: `dev-password` in local dev, or `SEED_DEV_PASSWORD`
when that is set. In production `dev` exists only when `SEED_DEV_PASSWORD` is
set.

## Docker

Both profiles build from the same `Dockerfile`. It has a `dev` stage (full
install, Stockfish, source) and a `runtime` stage (production dependencies,
the compiled API, and the Prisma client copied from the `base` stage instead
of generated at start), so the two environments run the same image contents.

### Development

```bash
cp .env.example .env
# Postgres on 5433 (so a local database can stay on 5432), API on PORT
docker compose -f docker-compose.dev.yml up --build
curl http://localhost:3001/api/health
```

Postgres and the API start together, the seed service below runs first, and
the source tree is bind-mounted with `npm run start:dev` for hot reload.

### Production

```bash
cp .env.example .env   # set APP_SECRET, POSTGRES_PASSWORD, SEED_ADMIN_PASSWORD
docker compose -f docker-compose.prod.yml up -d --build
curl http://localhost:3001/api/health
```

A one-shot migrator runs `prisma migrate deploy`, then the seed service runs,
and only then the API starts, so the runtime image itself never needs Prisma
CLI or network access.

### Seeding a fresh install

Both profiles run a one-shot `seed` service, and the API waits for it to
finish. It applies pending migrations (in the dev profile; the production
profile migrates in `migrator` first), then runs:

| Step | What it adds |
| ---- | ------------ |
| `npx prisma db seed` | the `admin` user, the `dev` user and its two sample games (development), and the curated detection lines. Production uses `SEED_ADMIN_PASSWORD` / `SEED_DEV_PASSWORD` |
| `npm run openings:import -- --seed` | the 3,865 book openings in `prisma/data/book-openings.tsv`, validated with chess.js, no network (3,891 `Opening` rows in total with the curated lines) |
| `npm run puzzles:import -- --seed` | 303 puzzles from the committed `prisma/data/puzzles.csv` (a CC0 slice of the Lichess database), no network and no `zstd` |

Every step upserts by its natural key, so the service is safe on each `up`
and a restart only fills gaps. Without it a fresh database has empty
`Opening` and `Puzzle` tables: `/training` reports that no book line is
stored, and `/api/puzzles/next` answers `404 No puzzles available`.

The production seed has no default passwords. Set `SEED_ADMIN_PASSWORD` in
`.env` before the first `up --build`: the seed then creates `admin` with it,
and without it no admin account is made and the seed logs a warning. `dev` and
its two sample games are created only when `SEED_DEV_PASSWORD` is set.

Both variables need at least 8 characters, because the API refuses shorter
passwords. A value applies at first create, and also to an account that still
has a documented default password (see the upgrade section below). The seed
never changes a password you set yourself, and it prints no passwords.

Development keeps the documented local logins (`dev` / `dev-password` and
`admin` / `admin-password`), so a fresh checkout works without extra setup. To
use other passwords in dev, set the same two variables in `.env`.

### Upgrading an install seeded before the passwords moved to env

An older install already has `admin` / `admin-password` and `dev` /
`dev-password`. The seed repairs those accounts on its next run, so no manual
`psql` step is needed:

1. Add `SEED_ADMIN_PASSWORD` to `.env` (at least 8 characters). Add
   `SEED_DEV_PASSWORD` only if you want the seeded `dev` account to stay
   usable.
2. Run `docker compose -f docker-compose.prod.yml up -d --build`. The seed
   service runs before the API starts.

On that run:

| Account | What the seed does |
| ------- | ------------------ |
| `admin` | If its hash is still `admin-password`, replaces it with `SEED_ADMIN_PASSWORD` and ends its old sessions. A password you already changed is left alone. |
| `dev` | Disables the account and ends its sessions, unless `SEED_DEV_PASSWORD` is set. The row and its two sample games stay; set `SEED_DEV_PASSWORD` and run the seed again to re-enable it, or delete it in the admin panel. |

A disabled account still answers `403 This account has been disabled: Seeded
dev account retired in production.` on login, while an archived account answers
`403 This account has been deleted.`. Check the result with
`docker compose -f docker-compose.prod.yml logs seed`: it prints whether it
replaced a default password, kept one, or disabled `dev`.

The full Lichess puzzle export is about 310 MB and needs `zstd` plus network
access, neither of which the images carry. Run the full import from a host
that can reach the database, for example the dev profile's published Postgres
port:

```bash
DATABASE_URL='postgresql://gml:gml@localhost:5433/gml?schema=public' \
  npm run puzzles:import -- --limit 20000
```

`docker compose -f docker-compose.dev.yml logs seed` shows the seed output,
and `docker compose -f docker-compose.dev.yml run --rm seed` re-runs it
without starting the API.

See `docs/backup-restore.md` (Postgres runbook) and `docs/load-sanity.md`
(concurrency notes).

## API surface (v0.2)

Interactive reference with request/response schemas and auth: `/api/docs`
(Swagger UI, served by the API itself).

| Method | Route                     | Purpose                                  |
| ------ | ------------------------- | ---------------------------------------- |
| POST   | `/api/auth/register`      | Create an account → bearer token         |
| POST   | `/api/auth/login`         | Username + password → bearer token (or a 2FA challenge) |
| POST   | `/api/auth/login/totp`    | 2FA challenge + TOTP/recovery code → bearer token |
| POST   | `/api/auth/2fa/start`     | Start TOTP enrollment → secret once      |
| POST   | `/api/auth/2fa/confirm`   | Confirm TOTP → ten recovery codes once   |
| POST   | `/api/auth/2fa/disable`   | Password + code turn 2FA off             |
| PATCH  | `/api/auth/profile`       | Update display name/email → updated user |
| PATCH  | `/api/auth/password`      | Change password → fresh session          |
| POST   | `/api/auth/recovery-code` | Issue a single-use recovery code         |
| POST   | `/api/auth/recover`       | Reset a password with a recovery code    |
| GET    | `/api/admin/users`        | Page, search and filter users (ADMIN only) |
| GET    | `/api/admin/users/:id`    | One user with counts and audit history  |
| GET    | `/api/admin/stats`        | User counts for the overview            |
| GET    | `/api/admin/invites`      | List registration invites               |
| POST   | `/api/admin/invites`      | Create an invite with an optional note   |
| DELETE | `/api/admin/invites/:id`  | Revoke an unused invite                 |
| GET    | `/api/admin/audit`        | Page the admin mutation trail (ADMIN only) |
| PATCH  | `/api/admin/users/:id`    | Change a user's role, disable them (with a reason) or re-enable them |
| DELETE | `/api/admin/users/:id?confirm=` | Archive a user (reversible until purged) |
| POST   | `/api/admin/users/:id/restore` | Restore an archived user           |
| GET    | `/api/health`             | DB + engine health probe                 |
| GET    | `/api/engine/health`      | Engine module health check               |
| POST   | `/api/engine/evaluate`    | Evaluate a FEN `{ fen, depth? }`         |
| GET    | `/api/openings`           | List known opening lines                 |
| GET    | `/api/openings/search`    | Search openings by name/ECO              |
| GET    | `/api/openings/detect`    | Detect opening from SAN move list        |
| GET    | `/api/games`              | Page the library: 20 rows by default, cursor, filters, `sort=playedAt&dir=asc\|desc` |
| POST   | `/api/games`              | Store a game (validated PGN)             |
| GET    | `/api/games/:id`          | Game detail incl. account + analysis     |
| DELETE | `/api/games/:id`          | Delete a game                            |
| POST   | `/api/analysis/:gameId/run` | Start (or re-run) analysis — `202`; poll GET |
| POST   | `/api/analysis/:gameId/cancel` | Cancel a queued/running analysis      |
| POST   | `/api/analysis/batch`     | Queue up to 20 games (`202`)             |
| GET    | `/api/analysis/:gameId`   | Analysis result incl. per-move data      |
| PATCH  | `/api/auth/timezone`      | Store the caller's IANA timezone (used for local days and hours) |
| GET    | `/api/progress/timeline`  | Progress snapshots for charts (`take` 1-365, default 20) |
| GET    | `/api/progress/summary`   | Aggregate stats over a window            |
| GET    | `/api/progress/coaching`  | Cached patterns + ranked weaknesses + suggestions |
| POST   | `/api/progress/snapshot`  | Record today's snapshot (skipped if no games today) |
| POST   | `/api/progress/backfill`  | Rebuild daily snapshots from game dates  |
| GET    | `/api/goals`              | List coaching goals (`status` filter, `take` max 100) |
| POST   | `/api/goals`              | Create a coaching goal                   |
| GET    | `/api/goals/:id/outcome`  | Goal weakness before/after adoption (null where evidence is missing) |
| PATCH  | `/api/goals/:id`          | Update a coaching goal                   |
| DELETE | `/api/goals/:id`          | Delete a coaching goal                   |
| GET    | `/api/platforms`          | List linked accounts (`hasToken`, game counts, `take` max 50) |
| DELETE | `/api/platforms/:id`      | Unlink an account and its imported games |
| POST   | `/api/platforms/link`     | Link a chess.com/Lichess account         |
| POST   | `/api/platforms/sync`     | Import a player's games (whole archive on the first sync) |
| POST   | `/api/platforms/token`    | Store a Lichess OAuth token (private games) |
| DELETE | `/api/platforms/token`    | Remove the stored platform token         |
| GET    | `/api/puzzles/next`       | Next unsolved puzzle + a server-owned solve session |
| POST   | `/api/puzzles/:id/attempt` | Judge a move in a solve session (`sessionId` required) |
| POST   | `/api/puzzles/:id/hint`   | Reveal the next hint level (1-3) for the current solve |
| GET    | `/api/puzzles/stats`      | Solved/streak/rating, session counts, timing, themes |
| GET    | `/api/training/book-openings` | Book opening drills (`color`, name/ECO `q`, `limit`) |
| GET    | `/api/training/book-openings/families` | Book lines grouped by name family or ECO (`color`, `by`) |
| GET    | `/api/training/book-openings/next` | Next book line to train for a colour |
| POST   | `/api/training/book-openings/:id/attempt` | Judge the clicked SAN move and store the attempt |
| GET    | `/api/training/book-openings/queue` | Practised lines due for review (`items`, `due`, `nextDueAt`) |
| POST   | `/api/training/book-openings/:id/review` | Grade one review pass and store its schedule |
| GET    | `/api/training/book-openings/overview` | Stored attempts, accuracy and completed lines |
| GET    | `/api/training/session` | Today's mixed session: due review, book, puzzle and endgame |
| GET    | `/api/progress/heatmap` | Your error squares, counted from stored moves (`take`) |
| GET    | `/api/progress/forecast` | Rating trend and projected date for `target` |
| GET    | `/api/progress/activity` | Daily action counts, current and longest streak |
| GET    | `/api/progress/weekly` | Measured facts for the last seven days |
| GET    | `/api/endgames/next` | Next endgame to convert (`kind=win`) or hold (`kind=draw`) |
| POST   | `/api/endgames/attempt` | Judge a guessed move against the goal; stores the attempt |
| GET    | `/api/endgames/stats` | Win and draw conversion rates |
| POST   | `/api/scouting/scan` | Opponent repertoire and prep sheet from public games |
| GET    | `/api/guess/games` | Analysed games you can replay in Guess your move |
| GET    | `/api/guess/:gameId/position` | First error position, without the answer |
| POST   | `/api/guess/:gameId/attempt` | Judge a guessed move against the game move and the engine |
| POST   | `/api/puzzles/:id/confidence` | State confidence before the first move |
| GET    | `/api/puzzles/calibration` | Stated confidence against the measured solve rate |
| POST   | `/api/vision/results`      | Store a vision run; server validates, recomputes accuracy and decides the level (60 req/min) |
| GET    | `/api/vision/stats`        | Per drill best score, last ten, trend, server level and rule |
| GET    | `/api/vision/history`      | Vision runs, newest first, cursor paginated (`take`, `cursor`, `drill`) |
| GET    | `/api/vision/blindfold/next` | Blindfold position from your analysed games (or `book`), signed token, `showMs` |
| POST   | `/api/vision/blindfold/attempt` | Score a blindfold rebuild (correct, missing, extra) and store the run (60 req/min) |
| GET    | `/api/bots`               | Static bots, then the caller's and the shared `profile:<username>` bots |
| POST   | `/api/bots/move`          | Bot reply to a FEN, with `source` for profile bots (60 req/min) |
| POST   | `/api/coach/comment`      | Judge one played move: classification, centipawn cost, engine move, note (60 req/min) |
| POST   | `/api/coach/suggest`      | Engine's suggested move for the side to move (60 req/min) |
| POST   | `/api/bots/profile/:username` | Start a profile build job (`202`, 5 req/min) |
| GET    | `/api/bots/profile/:username/build` | The caller's newest build for that username |
| GET    | `/api/bots/builds/:jobId` | One build job (only the user who started it) |
| PATCH  | `/api/bots/profile/:username` | Rename a bot the caller built |
| DELETE | `/api/bots/profile/:username` | Delete a bot the caller built |

## Bounded collections

Every authenticated collection is bounded. Details, defaults and the full
audit live in [`docs/pagination.md`](docs/pagination.md).

- `GET /api/games` is one user-owned stream across all linked accounts. It
  returns `{ data, nextCursor }`, ordered by `(playedAt, id)` with missing
  dates last. `take` defaults to **20** (maximum **100**); `nextCursor` is
  null on the last page. Pass `accountId` to scope to one linked account.
  Filters: `platform`, `timeClass`, `result`, `opening` (substring),
  `since`, `until`. One sort key, `sort=playedAt`, with `dir=asc|desc`.
  An unknown sort or a cursor issued for another sort/direction is a `400`.
  Each row also carries `analysisStatus`, `accuracyWhite`/`accuracyBlack`, and,
  for a completed analysis only, `evalSeries` (white-centric pawns after each
  ply) with the aligned `evalClassifications`, so the library can draw each
  game's evaluation graph without a second request.
- `/api/goals` defaults to 20 goals (max 100); `/api/platforms` defaults to
  20 accounts (max 50); `/api/progress/timeline` defaults to 20 snapshots
  (max 365). Charts ask for the window they draw explicitly.
- `/api/admin/users` is one user stream ordered by `(createdAt, id)`, newest
  first. It returns `{ data, nextCursor }`, `take` defaults to **25**
  (maximum **100**), and `query` is a case-insensitive substring of the
  username, email or display name. `role` and `status` filter it; `status`
  is `active|disabled|archived|all`, and omitting it lists active and
  disabled, so archived users are hidden by default. An admin edit or
  delete of the last active admin, or of themselves, is a `400`, never a
  silent no-op; an archive needs `confirm=` to match the username or email,
  and its audit row is `ARCHIVED` (`RESTORED` on undo).
- `/api/admin/stats` returns total, active, disabled, archived, admins and
  signups in the last 7 and 30 days in one read-only transaction.
- `/api/admin/users/:id` returns the profile, last login, linked accounts
  and their games, analyses per status, goals active/completed and the
  latest 20 audit rows. `User.lastLoginAt` is written on a successful
  login.
- `/api/admin/audit` is the mutation trail, newest first and keyset paged by
  `(createdAt, id)`; `take` defaults to **25** (maximum **100**), and
  `targetId` / `actorId` narrow it. Each row keeps the actor and target
  usernames, so deleting either keeps the history readable. The row is written
  in the same transaction as its change: a refused mutation logs nothing.
  A disable may carry a `reason` (max 200), which is stored with
  `disabledAt`, repeated by login (`This account has been disabled: …`) and
  cleared on re-enable.

```bash
# First page (20 newest games for the signed-in user)
curl -H "Authorization: Bearer $TOKEN" "http://localhost:3001/api/games"

# Next page
curl -H "Authorization: Bearer $TOKEN" "http://localhost:3001/api/games?cursor=$CURSOR"

# Filtered, ascending, larger page
curl -H "Authorization: Bearer $TOKEN" \
  "http://localhost:3001/api/games?platform=LICHESS&timeClass=BLITZ&opening=sicilian&sort=playedAt&dir=asc&take=50"
```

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
persisted.

### Solve sessions

`GET /api/puzzles/next` opens a `PuzzleSolveSession` and returns its
`sessionId` plus current metrics (`elapsedMs`, `wrongMoves`, `hintsUsed`).
Any other ACTIVE session for that user is abandoned (status `ABANDONED`,
final duration recorded). A session is valid for **two hours**; after that the
next attempt answers `410` and marks it abandoned. An attempt or hint for
another user's session is `403`; a session for another puzzle is `404`; a
finished session is `409`.

Every `POST /api/puzzles/:id/attempt` body is
`{ sessionId, fen, move }`. The server checks the FEN against the session's
current step and measures the duration from `startedAt`; a client-supplied
duration is not accepted. The final correct move completes the session exactly
once and returns `{ solved, durationMs, solution, session }`.

`POST /api/puzzles/:id/hint` body is `{ sessionId }`. Levels are progressive
and reveal only the current step:

1. the idea (mate, capture, promotion, castling, check, or the puzzle theme),
2. the source square,
3. the destination square.

No full UCI line or future move is returned. A solve with hint level 3
(destination revealed) is recorded but does not change the rating. Levels 1-2
still earn the normal win-only Elo (K=32). `GET /api/puzzles/stats` reports
`attempts` (event rows) separately from `sessions`, `wrongMoves`,
`averageSolveMs` and `averageHintsPerSolve`, so solved puzzles, sessions and
wrong tries are never conflated.

WebSocket (Socket.IO, same port, progress only — authenticated):

- handshake: `io(url, { auth: { token } })` with the bearer token; without a valid
  token the connection is refused with `connect_error` and no socket is created
- client emits `analyze:subscribe` `{ gameId }` (only games the token owns) and
  `analyze:unsubscribe`
- server emits `analyze:progress` `{ gameId, done, total }`, `analyze:complete`, `analyze:error`
- there is no client-triggered analysis event: start a run with
  `POST /api/analysis/:gameId/run` (202) so it goes through the queue

## Bots

`GET /api/bots` returns four static opponents (`club-player`, `learner`,
`club-competitor`, `advanced`), each a Stockfish search limited by
`UCI_LimitStrength` + `UCI_Elo`. `POST /api/bots/move { fen, botId }` answers
with one legal move; the client owns the game. A `profile:` reply also carries
`source: tree` or `source: engine`, so the arena can show where the move came
from. The build endpoint is idempotent per user and username, so the arena's
rebuild action is the same `POST /api/bots/profile/:username` call again.

`POST /api/bots/profile/:username` builds a `profile:<username>` bot and
answers `202` with a build job, because importing and analysing games takes
longer than one request. Stockfish cannot copy a style, so the profile copies
two measurable things: the player's own opening choices (the first 12 plies,
weighted by how often they played each move) and their centipawn-loss
distribution per phase. The bot opens from that tree, then asks the engine for
five candidates at the player's average rating and plays the one nearest
`best - sampledLoss`. A forced mate is always taken. A stored opening move that
is illegal in the actual position falls back to the engine.

A username that has no games imported yet is imported on demand: the newest 5
public games (chess.com first, then Lichess) are stored, analysed at depth 12,
and then the bot is built from them. A username that is not one of the
caller's linked accounts is a **shared** bot (`PlayerProfile.userId = null`,
`scope: shared`): it is built once and every signed-in user can pick it, and
nobody's account owns that data. A bot built from the caller's own linked
account belongs to them (`scope` = their user id) and only they can rename or
delete it (`PATCH`/`DELETE`, `403` for a shared bot). At least 5 readable
games are required; a rival's games must be public (games imported through a
stored Lichess token are skipped).

Build progress is streamed on the socket (`bot:subscribe { jobId }`, then
`bot:progress` / `bot:complete` / `bot:failed`; stages `searching`,
`importing`, `analysing`, `done`, `failed`), and the two GET routes return
the same job for a client that missed an event. Analysis accepts a shared
game (`account.userId = null`) and stores the run against the caller who
started it, so a rival's imported games can be analysed at all.

## Repertoire

`GET /api/repertoire` reads the player's newest 400 games and returns every
opening node they reached (games, record, win rate, average eval at ply 12), the first
move in each game that lost more than 50 centipawns, and a replacement for each
deviation repeated in at least three games: the engine's stored best move, or
the player's own best-scoring move at that node.

```text
GET  /api/repertoire          -> { games, analyzed, colors, nodes, deviations, trained, built }
POST /api/repertoire/build    -> { games, analyzed, deviations, nodes, cards }   (5 req/min)
```

A build replaces the stored `RepertoireNode` rows and creates one review card
per deviation, so the lines are trained through the same `/api/review` queue as
the player's own blunders. Rebuilding is idempotent: an existing card for the
same position is kept. No opening explorer is queried.

## Vision lab

Drill results are client played and server judged for plausibility:
`POST /api/vision/results` bounds attempts, duration and correct answers per
drill, rejects rates no human reaches, recomputes accuracy, and returns the
stored row with the level the server recommends. Promotion needs the last
three runs at a level to average at least 90% with the drill minimum of total
answers; three runs under 60% demote one step. That decision lives in one
pure function (`src/vision/vision.ts`), so a level can never be self-declared.
Blindfold recall serves a middlegame or endgame position from the caller's own
analysed games at the level piece count (about 4, 6, 8, 12, 16 non-king pieces
plus kings), or a trimmed book opening position with `source: book` when no
analysed candidate exists. The position rides in an HMAC token signed with
`APP_SECRET`; the attempt endpoint verifies it, scores placements square by
square, and stores the run. A day with at least one vision result of 10 or
more attempts counts toward the activity calendar and streak.

## Spaced review

A completed analysis creates one `ReviewCard` per player mistake or blunder
worth repeating: centipawn gap of at least 100, a stored best move, and a
position that was not already decided (±4 pawns for the mover). Cards are
deduped per user by normalized position, so a repeated mistake is one card.

```text
GET  /api/review/due?take=20      -> { data, total }   (bestMove/pv withheld)
POST /api/review/:id/attempt      -> { correct, expected, pv, interval, ease, lapses, reps, dueAt }
POST /api/review/:id/hint         -> { level, text, square }   (1 = piece + source, 2 = destination)
```

The attempt body is `{ fen, move }` (UCI). The stored move passes; another
legal move passes when its cached evaluation is within 30 centipawns of it
(Stockfish at depth 12 through `EvalCache`). SM-2 scheduling: a pass multiplies
the interval by the ease factor, a fail resets it to one day.

## Tilt

`GET /api/progress/coaching` also reports whether consecutive losses, long
sessions or a particular local hour are associated with worse results.

```text
patterns.tilt -> { sessions, enoughSessions, baseline, signals, finding, notes }
```

Games are grouped into sessions by a gap of 30 minutes or more. With fewer than
30 sessions the detector reports `enoughSessions: false` and no finding. Each
bucket (games after two consecutive losses, game number 4+ in a session, and the
local hour with the worst record) is compared with the player's baseline using a
one-sided two-proportion z-test; only `p < 0.05` with at least 10 decisive games
is a signal. The strongest one becomes a `tilt` weakness carrying the evidence
game ids and the practice step "stop after two losses". Text says "associated
with", never "caused by": the numbers measure a pattern, not a cause. Hours and
day boundaries follow `User.timezone`, not UTC.

## Data model (Prisma)

`User` → `PlatformAccount` (chess.com/Lichess username) → `Game` (PGN) →
`GameAnalysis` → `MoveAnalysis` (per-ply eval, centipawn loss, classification).
`ProgressSnapshot` stores daily aggregates keyed by the player's local day
(recorded nightly, on demand, and automatically after a sync or a completed
analysis); `CoachingGoal` tracks improvement goals; `Opening` caches opening
lines; `ReviewCard` and `RepertoireNode` hold practice material. `Puzzle` holds an imported Lichess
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
| `review`    | Review cards and SM-2 scheduling from own mistakes    |
| `repertoire`| Opening nodes and repeated deviations from own games  |
| `bots`      | Static bot play and generated `profile:` opponents     |
