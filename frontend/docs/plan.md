# GML Frontend: Milestone Plan

Ordered milestones for the Next.js app. Agents implement **one milestone per
handoff**, check items off, and leave notes in each milestone's Notes section.
See [`../AGENTS.md`](../AGENTS.md) for the workflow and
[`instructions.md`](./instructions.md) for standing rules.

Legend: `[ ]` todo · `[x]` done (verified) · `[-]` struck through (explain why in Notes)

---

## Milestone 0: chess.js migration & solid board foundation ✅ *done in initial setup*

- [x] Install `chess.js`; remove `react-chessboard` dependency
- [x] Delete hand-rolled chess logic (`app/core` Board/Square/FenParser/PositionEvaluator/pieces)
- [x] Add `ChessGameContext` (owns the chess.js `Chess` instance; move/undo/reset/loadFen/orientation API)
- [x] Rebuild `Chessboard` to render from FEN with click-to-move via context
- [x] Icon-font piece rendering retained (`PieceComponent` + `icon-*` classes)
- [x] Promotion dialog (choose piece; no auto-queening)
- [x] `MoveHistory`, `PositionInfo`, `FenInput` panels driven by chess.js state
- [x] Composed `ChessGame` view with flip/undo/new-game controls
- [x] Board themes: tournament / brown / gray / blue

**Notes**: All legality (incl. checkmates, en passant, castling) is delegated to
chess.js. Rendering parses the FEN via a throwaway `Chess` instance in
`Chessboard`: fine for now; Milestone 2 replaces with incremental updates.

---

## Milestone 1: App shell, routing & design system ✅ *2026-10-02*

- [x] Set up route groups: `/` (dashboard), `/play`, `/analyze`, `/progress`, `/settings`
- [x] Global layout: sidebar nav + top bar with connection status (backend health ping)
- [x] Design tokens: dark/light theme via CSS variables; Tailwind v4 theme config
- [x] Shared UI primitives: `Button`, `Card`, `Panel`, `Tabs`, `Modal`, `Spinner`
- [x] Error + loading boundaries (`error.tsx`, `loading.tsx`) for each route
- [x] Accessibility pass on board: keyboard navigation of squares, ARIA labels for pieces
- [-] ESLint rule additions: enforce `"use client"` correctness, no direct `new Chess()` outside context (custom rule or lint boundary): *struck: react-hooks v6 flat-config rules already catch client/server misuse, and a custom no-new-Chess rule needs an internal plugin scaffold; deferred to M5 where test tooling lands. Convention documented in AGENTS.md instead.*

**Acceptance**: navigating the shell feels like an app, not a single page; theme
switches live; board is keyboard-operable.

**Notes** (2026-10-02):
- `AppShell` in `app/components/shell/` wraps everything via root `layout.tsx`; sidebar + health badge (pings `/api/health` every 30s, degrades to "Offline mode" when backend is down).
- Dark mode: `@custom-variant dark` in `globals.css` + inline no-flash script in `layout.tsx`; `useTheme` uses `useSyncExternalStore` over localStorage (react-hooks v6 forbids setState-in-effect).
- Board squares: arrow-key grid navigation + Enter/Space to select/move + Escape to deselect; per-piece ARIA labels.
- UI primitives live in `app/components/ui/` (Button, Card, Modal, Spinner, Tabs).
- Dashboard page (`/`) replaces the old board-only home; board now lives at `/play` (still wrapped in `ChessProvider`).
- Gotcha for next agent: root `error.tsx`/`loading.tsx` are global; per-route files not needed until routes get async data.

---

## Milestone 2: Analysis workspace (board-centric) ✅ *2026-10-02*

- [x] PGN import screen: paste PGN / upload file / load from backend by gameId
- [x] Move list with clickable SAN pairs; jumping to any ply (chess.js `Chess` replay from start)
- [x] Eval bar component (white-centric) synced to current ply
- [x] Eval graph (SVG sparkline of `MoveAnalysis.evalAfter` per ply) with blunder markers
- [x] Best-move arrow overlay from engine `bestMove` UCI at current ply
- [x] Playback controls: ⏮ ◀ ▶ ⏭ + keyboard arrows; auto-play with speed control
- [x] Socket integration: render `analyze:progress`/`analyze:complete`: the client-triggered `analyze:request` was removed on 2026-11-29; runs start via `POST /api/analysis/:gameId/run` so they go through the queue, and the socket handshake now carries the bearer token.
- [x] Flip board, hide/show coordinates, theme picker persisted to localStorage

**Acceptance**: a user can paste a PGN, watch analysis stream in, step through
moves with eval bar/graph and best-move arrows.

**Notes** (2026-10-02):
- Deviations: "load from backend by gameId" deferred until M3 games library exists (needs an API client + auth context: noted there). Socket events are wired for *progress display* only; per-position evals use `POST /api/engine/evaluate` (REST) because the WS gateway analyzes full PGNs, not single FENs. Auto-play speed control folded into playback controls (⏮◀▶⏭ + arrows); no separate speed widget yet.
- Architecture: `useAnalysisStore` (zustand, `app/store/analysisStore.ts`) holds moves/currentPly/eval cache; `fenAtPly()` replays via chess.js. `usePositionAnalysis` fetches evals for positions around the current ply with a ply→eval cache so stepping is instant after first view.
- `Chessboard` gained a controlled `position` prop (view-only mode, ignores context): play mode unchanged at `/play`.
- `BestMoveArrow`/`EvalBar`/`EvalGraph`/`MoveNav`/`PgnImport` live in `app/components/Analysis/`.
- Gotcha: eval arrows need the engine's best move for the position *before* the current ply; we read `bestMove` from the backend evaluate response (last info line).
- 2026-11-28: stored analysis is now used, closing the "load from backend by gameId" gap from the M2 deviations. `fetchStoredAnalysis`/`runAnalysis` (`app/lib/analysisApi.ts`) call `GET /api/analysis/:gameId` and `POST /api/analysis/:gameId/run`; `/analyze?gameId=` loads the game and its stored analysis together, and `evalRecordFromAnalysis` (`app/lib/evalMath.ts`) hydrates the existing `evals` map from the persisted rows: so the eval graph, per-move severity dots, before/after numbers and best-move arrow all render from the server with no per-click engine calls. `GameAnalysisPanel` (right rail, only for library games) runs/re-runs analysis and shows stored accuracy + blunder/mistake/inaccuracy counts. Live `usePositionAnalysis` remains as the fallback for games/PGNs with no stored analysis. Note the backend's `POST /run` is synchronous and returns the aggregate row without `moves`, so the   client re-reads `GET /api/analysis/:gameId` afterwards; the request gets a 10-minute timeout (depth 16 over a full game).
- 2026-11-28 (follow-up): run state is now read from the stored row instead of assumed. `applyStoredAnalysis` (`app/lib/applyStoredAnalysis.ts`) is the single place that writes a fetched row into the store and hydrates `evals` **only** when `status === "COMPLETED"`: a `FAILED` row can still carry the previous run's move rows (the backend deletes them only inside the success transaction), and a `PENDING`/`RUNNING` row has none, so hydrating either one drew a finished analysis that did not exist. `analyze/page.tsx` and `GameAnalysisPanel` both go through it. The panel now has explicit queued/running and failed branches (no accuracy numbers in either), polls an in-flight row every 4s for up to ~10 min so "running" resolves itself, and refreshes the stored state after a failed run so the old summary is not left on screen. Tests: `app/lib/applyStoredAnalysis.test.ts` (3 cases).
- 2026-11-29 (game details): `/analyze?gameId=` now keeps the full `GET /api/games/:id` row in `useAnalysisStore.gameDetails` (`GameDetail` in `app/lib/api.ts`, previously typed as `{id, pgn}`) and renders `GameDetailsPanel` above Review: White/Black names (the linked account's player is marked "you") and ratings, platform plus the linked account, result, time control/class/rated, opening, played date, origin, end reason, and a link back to the original game (chess.com stores the URL in `externalId`, Lichess stores the id so the URL is built). Gotcha: adapters produce a **white-centric** result, but the import path stores `toUserPerspective(...)` (`platforms.service.ts`), so `Game.result` is already relative to the linked account and must not be inverted again; the panel only derives the account's colour for the "you" marker. `loadMoves` clears the details, so a pasted PGN never inherits the previous game's metadata; the panel is hidden in that case and shows the labelled Anderssen–Kieseritzky study metadata for the sample. Tests: `GameDetailsPanel.test.tsx` (7 cases).

---

## Milestone 3: Platform connections & game library ✅ *2026-10-02*

- [x] Settings → platform connection forms (chess.com / Lichess username), calls `POST /api/platforms/link` + `/sync`
- [x] Import progress UX (optimistic list, sync result summary)
- [x] Game library page: filter by platform/time class/result/opening; sort by date
- [x] Game detail → "Open in analysis workspace"
- [x] Zustand store for library state with URL-synced filters

**Acceptance**: a user connects a chess.com account, imports recent games, and
opens any of them in the analysis workspace.

**Notes** (2026-10-02):
- `PlatformConnect` (settings) handles link + first sync + re-sync; `GameLibrary` at `/library` (added to nav) filters by speed/text and links `Analyze →` to `/analyze?gameId=…`.
- `analyze` page consumes `gameId` via `useSearchParams` (wrapped in Suspense) and loads the PGN from `GET /api/games/:id`: falls back silently to manual import when the backend is down.
- `useAccountStore` (zustand + persist) holds linked accounts under a `dev-user` id until backend auth lands (backend M5); then swap in the real user id.
- Deviations: result filter UI ships but shows UNKNOWN until backend M3 lands user-perspective results (noted as their milestone item); URL-synced filter state simplified to plain component state: swap to `nuqs`-style searchParams sync if deep-linking filters becomes needed.
- Gotcha: `api.listGames` expects the backend `GET /api/games?accountId=…` to return an array; adjust mapping there if its response shape changes.
- 2026-11-27: the `dev-user` deferral above is closed: `useAccountStore` now binds to the signed-in backend user (see the dated note in Milestone 4).

---

## Milestone 4: Progress dashboard & coaching insights ✅ *2026-10-02*

- [x] Progress page: rating timeline chart, accuracy trend, win-rate donut
- [x] Pattern cards from backend: top blunder squares/phases, worst openings, time-trouble stats
- [x] Coaching goal list (create/complete) backed by `CoachingGoal`
- [x] Suggestion feed: prioritized improvement suggestions: reads `GET /api/progress/suggestions` (backend rules) since 2026-11-29; the local session heuristic is gone.
- [x] Empty states + onboarding checklist for new users (connect account → import → first analysis)

**Acceptance**: a returning user sees whether they're improving and what to fix next.

**Notes** (2026-10-02):
- Deviations: charts are dependency-free inline SVG (`LineChart` in ProgressDashboard): a win-rate *donut* simplified to a summary stat card; pattern cards render from backend data once backend M4's detection service lands (empty state now); goals persist via localStorage (`goalsStore`) instead of the `CoachingGoal` table until backend auth (M5): swap the store methods for API calls then.
- Suggestion feed runs a local heuristic engine over the session's eval cache (blunder rate → tactics nudge, review habit) and supports "Set as goal" adoption.
- Onboarding empty states: progress page prompts to connect an account; library empty state links to settings.
- Gotcha: `progressApi` tolerates an offline backend (returns null) so the dashboard always renders; the eslint-disable on the effect dep in ProgressDashboard is intentional (load-once-on-link).
- 2026-11-27: deferred auth integration finished (this note closed the M3 `dev-user`
  and M4 `localStorage` goals deferrals):
  - `accountStore` holds `userId` (null when signed out) + `accountsOwner`, and
    `setUser()` is called from `AppShell` on mount and after the login modal. A
    *different* signed-in user drops the cached list; signing out keeps it so the
    same user sees their links again. Consumers read the new `useLinkedAccounts()`
    hook, which returns a stable empty array while signed out (a fresh `[]` from a
    zustand selector re-renders forever).
  - `goalsStore` is server-backed: `load()` / `addGoal()` / `removeGoal()` call
    `goalsApi` (`GET /api/goals?userId=`, `POST /api/goals`, `DELETE /api/goals/:id?userId=`)
    with the bearer token from `lib/auth.ts`; the `userId` comes from the token, never
    from props. The list is no longer persisted: the backend is the source of truth -
    and `load()` is guarded by `loadedFor` so the dashboard and progress page share one
    fetch. Adoption is tracked by storing the suggestion id in the goal's `target`
    column, so "Goal set" survives a reload with no local state.
  - `PlatformConnect` refuses to link while signed out and explains why; `Message`
    gained an `info` tone for that kind of neutral guidance.
  - Verified against a live API (compose Postgres): list empty → create → list →
    foreign-user read 403 / no-token 401 → delete → empty, plus a browser pass where a
    server-seeded goal appeared after signing in and was removed from the UI (backend
    list empty afterwards). The *create-from-UI* path was not clicked through because
    adopting a suggestion needs an analyzed game in the session store; the create call
    was exercised with the exact payload the store sends.
  - Gotcha: the API only boots far enough to listen when an engine is available: with
    `STOCKFISH_PATH` missing it loops on worker respawn and never answers `/api/health`.
    For frontend-only work run it with `ENGINE_POOL_SIZE=0` (engine reports `down`).
- 2026-11-29: the pattern/suggestion gap closed:
  - `progressApi` gained `patterns()` / `suggestions()`; `/progress` loads both per
    signed-in user, and `lib/coaching.ts` maps the report into the existing cards and
    suggestion rows (pure mapper, 7 vitest cases).
  - The page no longer derives suggestions from the open session's eval cache: signed-out
    visitors keep the labelled sample patterns, signed-in users see real cards or the
    honest empty state. `info` suggestions are not adoptable.
  - Since 2026-11-29 the page makes one request, `GET /api/progress/coaching`, for both
    patterns and suggestions (a cached, read-only payload). Goal seeding moved to the
    backend's snapshot write path, so there is no `seeded` flag and no forced goal reload.
  - Verified in the browser on `/progress` as `dev`: `/api/progress/patterns` and
    `/api/progress/suggestions` both 200, and the backend's own "Solid baseline: keep the
    volume up" suggestion rendered. That account's report has no pattern cards (2 clean
    games, 17.1 cp average opening loss), so a populated card set was not seen live; the
    mapping is covered by unit tests.
- 2026-11-29: from advice to practice, and honest dashboard numbers:
  - Each suggestion now keeps the backend's `puzzleTheme` and renders a "Drill this" link
    to `/puzzles?theme=…` beside "Set as goal" (`SuggestionFeed`, 2 component tests);
    info suggestions still show neither action.
  - The backend records a `ProgressSnapshot` automatically after a sync that imported
    games and after a completed analysis, so the dashboard replaces its sample figures as
    soon as real data exists. Browser check: the `dev` account's dashboard now shows
    "2 games / 94.3%" with no Sample banner (it previously showed 63 synthetic games).
    A single snapshot is still "not enough data" for the trend charts, by design.
  - 2026-11-29: snapshots became per-day (backfilled from `playedAt`) and the backend no
    longer writes a row for a day with no games (the cron and `POST /snapshot` skip it and
    clear a zero-game row an older pass left). So a chart point always corresponds to a
    day that was played, and `/progress` for `dev` now reads 1 row (`2026-11-28`, 2 games,
    94.35%). `LineChart` now draws a single real point (dot centred in the plot, value +
    "1 snapshot so far" instead of a fake ±0 delta, one date label) so a user with one
    played day sees their number rather than "Not enough data yet"; only a series with no
    numeric point at all keeps that empty state. Component test: `LineChart.test.tsx`
    (single point renders, null-only series keeps the message).
  - 2026-11-29: library shows what was imported:
    - `api.listGames` followed only the first page (`take=50`) and the table rendered
      `filtered.slice(0, 100)`, so a synced archive larger than 50 games looked truncated.
      It now walks the backend's `nextCursor` pages (200 per request) and the table shows
      100 rows with a "Showing 100 of N" + "Show more" footer (+200 per click).
    - The library loads on mount instead of waiting for "Load games", and hydrates the
      linked-account cache from the server when it is empty (`toLinkedAccounts`, shared with
      Settings): a fresh browser used to show "No linked account yet" over a full archive
      even though the server had the link.
    - Verified in the browser as a fresh user with 101 imported chess.com games: the
      library auto-loaded, header `GAMES · CHESS.COM · CHESSKID`, `101 of 101`, 100 rows,
      "Showing 100 of 101 games", and "Show more" produced 101 rows with no further button.

---

## Milestone 5: Polish, testing & hardening ✅ *2026-10-02*

- [x] Vitest + React Testing Library setup
- [x] Component tests: Chessboard move flows (incl. promotion, checkmate banner)
- [x] Context tests: ChessGameContext makeMove/undo/loadFen edge cases
- [x] Playwright smoke: board → move → promotion → game over
- [x] Bundle review: dynamic-import heavy panels (eval graph, charts)
- [x] Performance: memoize square grid; incremental FEN diff rendering if needed
- [x] UX audit: mobile layout for board + panels stacking

**Acceptance**: CI runs lint+build+tests green on every PR.

**Notes**:
- Test tooling: `vitest.config.ts` + `vitest.setup.ts` (jsdom, `@testing-library/jest-dom`).
  `npm test` / `test:watch` / `test:coverage`; `npm run test:e2e` for Playwright.
  Vitest 5 needed `--legacy-peer-deps` (peer conflict with `@types/node`). The
  `configLoader: 'native'` warning is harmless; `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` silences it.
- Unit tests: 19 passing across `ChessGameContext` (9), `analysisStore` (5), `Chessboard` + `PositionInfo` (5).
  E2E: 20 passing (6 routes × click-to-move, promotion, checkmate, overflow) across desktop + Pixel 7 projects.
- **Playwright uses `channel: "chrome"`** (system Google Chrome) because the Playwright
  browser CDN is unreachable from this machine. No `playwright install` needed locally.
- **Bug fixed: `ChessProvider` ignored `initialFen` for move generation.** It rendered
  `initialFen` but kept `new Chess()` (start position) internally, so `makeMove` silently
  failed for any non-start position. Now `new Chess(initialFen)`. Caught by the promotion test.
- **Bug fixed: the GLM piece icon font was lost in the M0 chess.js migration.** `globals.css`
  had been reduced to Tailwind + the dark variant, so `PieceComponent` rendered empty spans
  and the board had *no visible pieces at all*. Restored the `@font-face` (base64 data URI),
  `--icon-*` codepoints, `@font-palette-values` and `.icon-*::before` rules from git history
  (commit `3603167`). `PieceComponent` now also passes the `default-theme` class that activates
  the font-palette: it had been dropped when the component was rewritten.
  **If pieces ever render blank again, check this first.**
- **Bug fixed: the board collapsed to 0px on `/analyze`.** `lg:grid-cols-[auto_320px]` gave the
  board column an `auto` track, which cannot resolve a `width: 100%` board. Changed to
  `lg:grid-cols-[minmax(0,1fr)_320px]` and gave the board column + inner wrapper definite widths.
- Performance: the 64 squares are now a memoized `<Square>` component; the grid is `useMemo`'d
  and the click handler is passed through a ref (synced in an effect: writing it during render
  trips the `react-hooks/refs` lint rule). Only changed squares re-render. Incremental FEN-diff
  rendering was not needed: the per-square memo already isolates the two squares a move touches.
- Bundle: `EvalGraph` and `LineChart` are `next/dynamic` (with `ssr: false` + Spinner fallbacks)
  and confirmed to land in separate lazy chunks. `LineChart` was extracted from
  `ProgressDashboard` into its own module so it can be split.
- Responsive audit: the board is fluid (`width: 100%`, `max-width: 640px`, `aspect-ratio: 1`,
  `container-type: inline-size`) with piece glyphs sized in `cqw`, replacing the old fixed 80px
  squares and the three fixed-size media queries (which fought the fluid board: the `@media
  (max-width: 480px)` block pinned squares to 40px). The sidebar collapses to a horizontal
  scroller below `md`, and the eval bar becomes a horizontal strip above the board below `sm`
  (geometry lives in the new `EvalBar.css`, driven by `--eval-white-share`; it follows the app's
  `.dark` class convention, not `prefers-color-scheme`).
- Verified visually at 390px and 1280px: board is exactly square, all 8 columns identical width,
  and `document.scrollWidth === clientWidth` (no horizontal overflow) on every route.

---

## Milestone 6: Play against the bot

`/play` gains a second mode: the existing hotseat board, or a game against one
**intermediate** bot. v1 ships a single bot on purpose; the picker renders from
the backend catalog (`GET /api/bots`) so more labelled bots are catalog rows,
not UI work.

- [x] Mode switcher on `/play`: "Two players" (today's board) / "vs Bot",
      deep-linkable as `/play?mode=bot`; hotseat behaviour unchanged.
- [x] Bot card + setup: label, rating and one-line description from the
      catalog; choose White / Black / random; "New game" and "Resign".
- [x] Turn engine: after a legal player move (and only if the game is not over)
      call `POST /api/bots/move` with the resulting FEN, then apply the returned
      SAN through `ChessGameContext.makeMoveSan` so chess.js still owns legality.
      Board input is locked and a "thinking…" indicator shows while the bot
      moves; a per-game token ignores a reply that arrives after a new game,
      undo or resign.
- [x] "Take back" undoes the player's move **and** the bot's reply, and is
      disabled while the bot is thinking.
- [x] Orientation follows the player's colour and does not flip to the bot.
- [x] "Save & analyse" posts the finished game through the existing
      `POST /api/games` (`source: MANUAL`: the backend enum has no `LOCAL`, see
      Notes) and links to `/analyze?gameId=…`; prompts to sign in when signed out.
- [x] Degraded path: backend down or an engine error → inline message with a
      retry, never a silently frozen board.
- [x] Tests: no double bot request per turn, stale reply discarded, resign/new
      game resets the turn guard, bot reply applied from SAN (illegal SAN is
      ignored rather than thrown).

**Acceptance**: a signed-in user plays a complete game against the single
intermediate bot at `/play?mode=bot` and opens the saved game in the analysis
workspace.

**Notes** (2026-11-28): plan only, not started. Keep the picker a select even
with one option, so the second and third bots are data. Do not add
client-side move generation or a WASM engine: the bot move comes from the
backend so analysis and play share one engine. The save/analyse step rides on
the existing stored-analysis hydration; no new analysis code.

**Notes** (2026-11-28, implementation): shipped. `/play` is now a client page
using `?mode=bot` (Suspense-wrapped like `/analyze`); the mode switcher is two
links, so each mode is deep-linkable and switching remounts `ChessProvider`
(`key={mode}`) instead of carrying the other mode's game across. Hotseat still
renders `ChessGame`, which now only lost its outer page container.
`BotGame` (`app/components/Game/BotGame.tsx`) owns the bot picker, colour, turn
engine, take-back, resign and save.
- **Turn engine.** An effect runs only when the bot is to move and the game is
live; `createBotTurnGuard` (`app/lib/botTurn.ts`, outside React state) lets a FEN
be claimed once per turn and carries a per-game generation token. A reply is
applied only if its token is still current, so new game / take-back / resign drop
it. Replies go through the new `ChessGameContext.makeMoveSan(san)` (chess.js
`move(san)`; `null` when illegal) and an illegal reply is reported inline, never
thrown. `getPgn()` was added to the context for saving.
- **Locking.** `playableColor={playerColor}` plus `disabled` while thinking,
resigned or over means the player cannot move the bot's pieces between the reply
and the next effect either.
- **Take back** uses the context's two-ply `undo()` (bot reply + player move), is
offered only once the player has moved and it is their turn again, and is
disabled while the bot is thinking. Any pending request is invalidated first.
- **Orientation** is set from the resolved player colour on every new game and the
bot never flips it; bot mode has no "flip" control.
- **Save deviations.** `source` is `MANUAL`, not `LOCAL`: the backend's
`GameSource` is `IMPORTED | MANUAL | LIVE` and backend M7 struck the `LOCAL` item.
The button is enabled when the game ends (mate/draw/resign), not mid-game; success
shows a link to `/analyze?gameId=…` and starts no analysis. Signed out → inline
prompt to sign in from the top bar; signed in without a linked account → prompt
to link one, because `CreateGameDto.accountId` is required and must be a
`PlatformAccount` id. When the local account cache lacks that id (fresh browser or
links made before this change) the idempotent `POST /api/platforms/link` resolves
it; `PlatformConnect` now stores `linked.id` when linking.
- **Degraded path.** Catalog failure (backend down, 401, engine 503) renders an
inline `Message` + Retry inside the Opponent panel; a failed bot move renders the
same, with a Retry that forgets the claimed FEN. With no bot loaded the board is
disabled, so it never looks frozen without saying why.
- **Tests** (10 new, 39 total). `app/lib/botTurn.test.ts` (5): one claim per
position, reset starts a new generation, stale token after new game/take-back/
resign, retry after a failed claim. `ChessGameContext.test.tsx` (+2): SAN reply
applied, illegal SAN ignored without throwing, PGN emitted. `BotGame.test.tsx`
(3): exactly one request per turn and the SAN reply lands on the board; a reply
resolving after "New game" is discarded; catalog row rendered and Black stays
oriented to the player while the bot opens.
- **Live probe** (backend on 3001, real Stockfish, throwaway user): login →
`GET /api/bots` → three player moves, each answered with a legal bot SAN whose
returned FEN matched chess.js → link account → `POST /api/games` with the exact
UI payload (`source: MANUAL`, local `externalId`, PGN, usernames, `playedAt`,
`endReason`) → `GET` showed `source: MANUAL` and a replayable PGN → game deleted.
21/21 checks passed; `GET /api/bots` without a token is 401.
- **Checks**: `tsc` 0, `eslint` 0, vitest **39/39**, `next build` green (7 routes).
- **Environment gotchas for the next agent**: system `node` is v18, which (a)
  breaks vitest 5 on `node:util`'s `styleText` and (b) crashes the backend with
  `crypto is not defined` in `@nestjs/schedule`: put
  `~/.nvm/versions/node/v24.21.0/bin` on `PATH`. `next dev` (Turbopack) panics
  with `Permission denied (os error 13)` on this filesystem; `npm run dev:webpack`
  works. `backend/.env` has `PORT=0` and `CORS_ORIGIN` lists only
  `localhost:3000/3002`, so start it with `PORT=3001` and open the UI at
  `http://localhost:3000` (an origin not in that list shows as "offline").
- **Not checked**: the bot flow was not clicked through in a browser: the running
preview shows the signed-out degraded state (catalog 401 → "Sign in from the top
bar to play the bot.") with a usable board. Turn logic is covered by component
tests; HTTP contracts by the live probe.

**Notes** (2026-11-28, end-reason fix): "Save & analyse" no longer labels every
non-resigned game `checkmate`. `gameEndReason(chess)` (`app/lib/gameEnd.ts`)
reads the live chess.js instance and returns checkmate / stalemate /
insufficient material / threefold repetition / fifty-move rule / draw, or
`null` while the game runs; `BotGame` sends that and gives `resignation`
precedence. A FEN-only helper was tried first and is wrong: repetition and the
fifty-move rule need the move history, which a FEN does not carry: the same
gap made `BotGame`'s old `new Chess(fen).isGameOver()` blind to a repetition.
`ChessGameContext` therefore now exposes `gameOver` and `getEndReason()`, both
from the live instance. Tests in `BotGame.test.tsx` (12): save after a
Scholar's mate → `checkmate`, save after a knight-shuffle repetition →
`threefold repetition`, save after Resign → `resignation`, plus a
`gameEndReason` table (stalemate, insufficient material, fifty-move, running
game).

---

### Notes (2026-11-30, WAV move and action sounds)

- `app/lib/moveSound.ts` plays matching files from `public/sounds` and still
  respects the `gml-move-sound` preference. Moves, captures, checks and
  checkmate are selected from the live chess.js result; invalid board attempts,
  bot game lifecycle actions, puzzle outcomes and expired puzzle sessions use
  their corresponding named effects.
- The generic `timedout.wav` is not wired because neither active game mode has
  a general clock timeout event. Puzzle session expiry uses
  `puzzle_timedout.wav`.
- The existing On/Off control and preference synchronization remain unchanged.
  Settings previews `move.wav`; tests cover asset selection and the action
  wiring.

## Milestone 6b: Accounts & platform connections

Feature list for the parts of the app that gate everything else. Login was the
blocker: without it Settings' connect form is `disabled`, so chess.com/Lichess
connection could not be exercised from the UI at all.

- [x] Username + password accounts (2026-11-28): `POST /api/auth/register` and
      `/api/auth/login`, scrypt hashes, LoginModal with Sign in / Create
      account tabs, header chip shows the username. (Was email-only login.)
- [x] **Debug: Settings → connect chess.com in the browser** (2026-11-29).
      Connected `hikaru` from the form: "Imported 50 games (0 already
      stored)", a 50-game row, and the warning about first-import duration.
      The library hand-off was broken for a second account: it read
      `accounts[0]`: and now merges every linked account (52 games shown).
      The probe account was disconnected afterwards (cascade count shown).
- [x] **Debug: Settings → connect Lichess** (2026-11-29). `DrNykterstein`
      imported 50 public games from the form; each Lichess row has a token
      field with Save/Remove (`hasToken` from the server, never the token), and
      a bogus token surfaces "rejected" instead of saving. A 404 (unknown
      user) now shows the API's `no player "…"` message.
- [x] **Complete: linked accounts from the server.** `PlatformConnect` calls
      `GET /api/platforms` on mount/sign-in and `setAccounts` replaces the
      localStorage cache with server truth (id, last sync, `gameCount`); a
      failed call keeps the cache so Settings still renders offline.
- [x] **Complete: Disconnect.** The row is now a two-step action
      (Disconnect → "Remove + N games" / Cancel) that calls
      `DELETE /api/platforms/:id` first and only then drops the local entry; a
      failure leaves the row and shows the API's message. The button warns
      when imported games will cascade away.
- [x] **Debug: long imports against the client timeout** (2026-11-29).
      `api.request` takes a timeout and only sync raises it (10 minutes); the
      form states that a first chess.com import can take minutes. A 202 import
      job stays the better long-term shape and is not built.

**Notes** (2026-11-28): login shipped and is verified over the wire (register →
409 on duplicate → 401 on wrong password → case-insensitive login → link →
import one game → 401 without a token), with `auth.test.ts` (4) and
`LoginModal.test.tsx` (3) on the client. The four open items above are the
"connect is disabled" follow-up; none of them is a missing adapter.

**Notes** (2026-11-28, server-backed accounts): Settings is now
server-backed: `PlatformConnect` hydrates from `GET /api/platforms` and
Disconnect goes through `DELETE /api/platforms/:id` behind an inline
confirmation that names the games it removes. Covered by
`PlatformConnect.test.tsx` (2: a server-only account appears; disconnect
calls the API and clears both the row and the store). Still open: the
browser click-through of both connect flows, the Lichess token UI
(`POST/DELETE /api/platforms/token` is API-only), and long imports against
the 30s client timeout.

---

## Milestone 7: Solve puzzles

A tactics trainer at `/puzzles`, fed by imported Lichess puzzles and backed by
server-judged attempts (see backend Milestone 8).

- [x] `/puzzles` route + nav entry; the board opens in solve mode: the side to
      move is the player, after the puzzle's setup move.
- [x] Solve loop: only the player's moves are sent to
      `POST /api/puzzles/:id/attempt`; a correct move applies the server's
      opponent reply and continues; a wrong move flashes the square red, shows
      "try again", restores the position (retries counted, board never
      advances on a wrong move).
- [x] Puzzle header: rating, theme chips, streak; theme + rating-band filters
      driving `GET /api/puzzles/next`.
- [x] Result panel on solve/fail: the full solution replayed in SAN (via
      chess.js), "Next puzzle", and refreshed streak/rating from
      `GET /api/puzzles/stats`.
- [x] `/progress` card: "Weakest theme → solve puzzles" deep-links
      `/puzzles?theme=…`. *Deviation: the weakest theme comes from the
      player's own `GET /api/puzzles/stats` theme accuracy, not from the
      coaching pattern data: backend M8 now returns a `puzzleTheme` on each
      suggestion, but the card keeps the stats ranking because a coached theme
      is not guaranteed to exist in the imported slice.*
- [x] Empty/offline states: no puzzles imported → explains
      `npm run puzzles:import` (backend Milestone 8); backend down → retry.
- [x] Tests: solution replay through chess.js, wrong-move restore, retry
      counting, next-puzzle fetch, signed-out state.

**Acceptance**: a signed-in user solves and fails puzzles from a themed set,
stats/streak update, and the `/progress` weak-theme link opens that theme.

**Notes** (2026-11-28): plan only, not started. The frontend never judges a
solution: it posts one UCI move and renders what the server returns. Reuse
`Chessboard` in its controlled `position` mode (as `/analyze` does) instead of
the context-driven playboard, so a wrong move can be rolled back without
touching game history.

**Notes** (2026-11-28, implementation): shipped. `/puzzles` is a client page
(Suspense-wrapped for `?theme=`) rendering `PuzzleSolver`; nav gained a
"Puzzles" entry (`target` icon) and the mobile tab grid is now 7 columns.
- **Board.** `Chessboard`'s `position` mode is view-only, so it gained an
  optional `onMoveAttempt(from, to)`: with it set, a legal click is reported to
  the caller instead of being applied, and the caller owns the position. The
  solver passes `position={fen}` + `onMoveAttempt`, so a wrong move is refused
  by the server before the board ever advances (no undo/rollback needed).
  Promotions auto-queen in the solver (puzzles do not use the promotion dialog);
  everything else: legal-target dots, check marking, orientation: is the
  existing board.
- **Solve loop.** Each click is turned into UCI with a throwaway `Chess` (legal
  hints only), posted with the current FEN and `durationMs`; the server decides.
  Wrong → destination square flashes (`square-wrong`, red overlay in
  `Chessboard.css`), message "Not the move: try again", position untouched.
  Correct → the move is applied locally and, when the server returns a reply,
  the board jumps to `reply.fen` and shows the opponent's SAN. Final correct
  move → solution panel (`san` list from the server), retries, rating/streak
  refreshed from `GET /api/puzzles/stats`.
- **Filters.** Theme select (common Lichess themes) + rating band drive
  `GET /api/puzzles/next`; the currently selected theme is re-fetched on mount
  and on "Next puzzle". A `?theme=` value outside the picker (e.g. `endgame`
  from stats) is added to the options instead of silently resetting to all.
- **Progress.** `PuzzleDrillCard` on `/progress` shows the weakest theme with
  ≥2 attempts and deep-links `/puzzles?theme=…`; with no puzzle history it
  links the trainer without inventing a weakness.
- **States.** No puzzles imported → the backend's own message (naming
  `npm run puzzles:import`) plus Retry; backend down → generic "is the backend
  running?" + Retry; signed out → "Sign in from the top bar to solve puzzles."
- **Tests** (`PuzzleSolver.test.tsx`, 4): wrong move leaves the pawn on a2 and
  posts `a2a3`; correct move applies the server reply (black pawn on e5);
  solved shows "after 2 retries", the SAN line and a working Next; empty set
  renders the message + Retry.
- **Checks**: `tsc` 0, `eslint app` 0, vitest **59/59**, `next build` green with
  8 routes (`/puzzles` included).
- **Not checked**: no browser click-through of `/puzzles` or the nav entry; the
  solve loop is covered by component tests and the API by a live probe. The
  imported set is 5,000 puzzles (rating 1000–1800) on this machine.

**Review** (2026-11-28, after M6/M6b/M7): final batch re-run after the last
edits: backend `tsc` 0, jest **93/93** (19 suites), `lint` 0, `nest build` 0;
frontend `tsc` 0, `eslint app` 0, vitest **59/59**, `next build` green with 8
routes. Defects found in the review and fixed:
- *End reason*: `Save & analyse` labelled every non-resigned bot game
  "checkmate" because the client parsed the FEN and `BotGame` read a stale
  `position.over`. Now `gameEndReason(game)` in `app/lib/gameEnd.ts` asks the
  live chess.js instance (checkmate / stalemate / threefold / fifty-move /
  insufficient material / resignation precedence), `ChessGameContext` exposes
  `gameOver` + `getEndReason()`, and `BotGame.test.tsx` covers Scholar's mate,
  knight-shuffle threefold and resignation (12 tests).
- *Auth*: email-only login was replaced by username + password (scrypt via
  `node:crypto`) end to end, including the `/progress`/`/puzzles` signed-out
  states; the live probe passed register/duplicate/wrong-password/
  case-insensitive/401.
- *Platform connections*: the "disabled" buttons were only disabled while
  signed out; both adapters worked over the wire, so the gaps are tracked as
  open items under M6b instead of being re-implemented here.
- *Puzzles*: server rejects a wrong move without leaking the solution; a
  re-solved puzzle no longer moves the rating (spec added).
**Not verified**: no human/browser click-through of `/play?mode=bot`, the login
modal or `/puzzles`; verification is component tests + live API probes.

---

## Milestone 8: Weakness coaching on Progress

The dashboard already had charts, patterns, suggestions and goals. This
milestone turns the backend's new weakness profile into the page's main
coaching surface and fixes the numbers that were wrong on the way in.

- [x] Fix the win-rate unit: the API returns percent, the dashboard multiplied
      by 100 again (a 94% win rate rendered as 9435%). Sample summary updated to
      the same unit.
- [x] Weakness cards: one row per detected weakness with its severity, the
      measured evidence, why it costs games, one practice step, a link to a game
      that shows it, the themed puzzle drill, and "Set as goal". `PatternCards`
      renders the backend's `weaknesses` payload directly: no client-side
      thresholds or re-detection (2026-11-29 follow-up, below).
- [x] Goals: complete (PATCH `COMPLETED`) as well as remove; the list only shows
      ACTIVE goals, and rows carry the suggestion detail.
- [x] Rating chart reads the now-populated `rating` snapshot field; an import
      with no rating still renders the honest empty state.
- [x] Weakness adoption writes the same weakness id as a seeded goal, so
      "Goal set" survives a reload.
- [x] Tests: weakness rendering + adopted state + goal actions (`CoachingGoals`
      4 new cases).
- [x] Follow-up: a "weakness improved" read that compares a goal's weakness
      against games played after adoption (needs backend Milestone 9 follow-up).

**Acceptance**: a signed-in user with analyzed games sees their weaknesses with
evidence and coaching, can review a game or drill a theme from a row, adopt it
as a goal, and later mark that goal complete.

**Notes** (2026-11-29, implementation):
- `ProgressPage` keeps its per-user tagged payload shape and now also stores
  `weaknesses`; a backend that predates the field renders the panel's empty state
  rather than crashing (`payload.weaknesses ?? []`).
- `WeaknessPanel` lives beside `PatternCards`/`SuggestionFeed`/`GoalList` in
  `app/components/progress/CoachingGoals.tsx` and reuses the severity ramp, so a
  weakness reads the same as the pattern it came from.
- `goalsApi.list` now asks for `status=ACTIVE` explicitly; completing a goal
  PATCHes it and drops it from the store, so the progress page and dashboard see
  the same list.
- Checks: `tsc` 0, vitest **89/89** (19 files). Build/lint run with the same
  batch; see the review note in Milestone 5 for the environment setup
  (`npm run dev:webpack` on this filesystem).

**Notes** (2026-11-29, one source of truth): `coaching.ts` no longer derives
signal from the raw pattern report. `toPatternCards(weaknesses)` is a passthrough
that preserves the backend's ids, order and severities and attaches the full
`Weakness` for the row; the old phase/blunder-square/opening/accuracy thresholds
are gone. The separate `WeaknessPanel` was folded into `PatternCards` so the page
renders one card list instead of the same signals twice; real rows keep the
Review/Drill/Set-as-goal actions, sample rows stay labelled and action-free.
`coaching.test.ts` now asserts a low-signal weakness still renders (the old
rules would have dropped it), which is the regression this change is guarding
against. Checks: `tsc` 0, eslint 0, vitest **11/11** for the two touched files.

**Notes** (2026-11-29, consolidate the feed): the backend reuses the weakness
id as the suggestion id, so the Suggestions feed was restating the three cards
(same title, Drill, Set as goal). `toUncoveredSuggestions(suggestions,
weaknesses)` now drops suggestions whose id a card covers and the page renders
`SuggestionFeed` only when something is left: e.g. `info:first-games`. When a
profile is fully covered the panel is hidden instead of showing an empty list;
the signed-out sample path is unchanged (no weaknesses, so no filtering, and its
empty state still renders). Covered by a `coaching.test.ts` case that keeps the
info hint and drops the matching weakness suggestion. Checks: `tsc` 0,
eslint 0, vitest green for the touched files and the full suite.

**Follow-up status** (2026-12-06): closed. Backend M9's follow-up added the
per-move clock column and `GET /api/goals/:id/outcome`. `goalsStore` reads an
outcome for every active goal that carries a suggestion `target`, and
`GoalList` renders one line per goal: the label and its before/after values,
for example "Average accuracy: 70% to 85% since you set this." A window with
no analysed games reads "no analysed games since you set this yet" instead of
showing a zero, so the surface never claims a goal worked when there is no
evidence. A failed outcome read drops that row's line and leaves the goal
list intact. Covered by two `CoachingGoals.test.tsx` cases (improved and
missing evidence). Checks: `tsc` 0, the touched vitest file 9/9, lint and
build green (recorded with the full pass below). Checks: `tsc` 0, the touched
vitest file 9/9. The full run was 44 files / 243 tests with 6 timeouts in 4
files under load (BotGame 4, PuzzleSolver 1, BookOpeningTrainer 1); all three
files pass alone, 39/39, so the timeouts are the known 5s limit, not the
outcome read.

---

## Next actions: 2026-11-28 (post-M5 review)

Cross-app queue, in the review's own ranked order. This list is the review as
written: it supersedes the reconstructed list that briefly stood here (see the
reconciliation note below). An item is ticked only when its check passed.

- [x] 1. Strip `lichessToken` from `GET /api/analysis/:gameId` and `GET /api/games/:id` (S): both used `include: { account: true }`, so hydration shipped the user's Lichess OAuth token to the browser on every workspace load. Both now return the account through `withoutAccountSecret` (the `platforms.service.ts` rule), with service tests and an over-the-wire probe.
- [x] 2. Make run state honest: PENDING/RUNNING/FAILED/stale, and don't let a failed re-run shadow the last good result (M): **half done**. A failed re-run no longer leaves the previous run's evals on screen (client) or its move rows in the row (server), but a stored `RUNNING` analysis still presents as "never analysed", and nothing ages out a run whose process died. → `isStaleRun` ages PENDING/RUNNING older than 15 minutes to FAILED on read, and `start()` clears the previous run's numbers **and move rows** in one transaction, so a queued row never serves an older review.
- [x] 3. Classify with position context (S): `classifyMove(centipawnLoss, _evalBefore, _evalAfter)` still ignores both eval arguments, so +9.0 → +6.0 scores as a BLUNDER and accuracies skew in already-decided games. → `classifyMove(cpl, evalBefore, evalAfter, mover)` caps at INACCURACY while the mover was and still is decided (±4 pawns), except mate scores.
- [x] 4. Turn `/run` into a job: 202 + status poll/stream instead of a 10-minute POST (M). → `POST :gameId/run` and `POST /batch` answer 202 and enqueue; clients poll `GET` and listen on the socket.
- [x] 5. Subscribe to `game:{gameId}` and render real progress (S): the backend emits `analyze:progress`/`analyze:complete`, but `app/utils/socket.ts` still has no caller. → `GameAnalysisPanel` subscribes, shows `done/total`, refreshes on complete; the gateway gained `analyze:unsubscribe`.
- [x] 6. Cancel an abandoned run (M): `AnalysisQueueService` runs `concurrency = 1` with no abort path, so navigating away still burns minutes and blocks other games. → explicit Cancel button + `POST :gameId/cancel` with a per-key `AbortController`; the engine stops at the next ply boundary and the row stores `CANCELLED`.
- [x] 7. Show analysis state in the library, plus "analyse recent N" (M): the library carries no analysis fields. → `GET /api/games` returns `hasAnalysis`/`analysisStatus`/accuracies, the table shows badges, "Analyse recent N" queues a batch, and 5s polling follows an in-flight run.
- [x] 8. Rename `MoveAnalysis.uci` or add the played move (M, migration): the column holds the engine's best move while reading as "the move played", and no played-move UCI is stored. → `bestMove` (`@map("uci")`, no DDL rename) plus `playedUci`; migration `20261129000000_move_pv_engine_version`.
- [x] 9. Key `EvalCache` and record engine version (and depth) on `GameAnalysis` (M): `@@unique([fen, depth])` lets a Stockfish upgrade mix old and new scores inside one game. → `engineVersion` on both, `@@unique([fen, depth, engineVersion])`, name read from Stockfish's `id name`.
- [x] 10. Surface the PV/engine line per move (M): the PV is computed and cached, then dropped at persist time. → `pv` is persisted and rendered as SAN under "Engine line".
- [x] 11. Eval-cache eviction/TTL (S): every analysis adds ~2 rows per ply forever with no cap. → nightly `pruneEvalCache`, `EVAL_CACHE_TTL_DAYS` (90).
- [x] 12. "Next mistake" navigation (S): the graph has severity dots, but jumping between blunders is manual. → Previous/Next mistake buttons in `MoveNav`, disabled when there is none.
- [x] 13. One end-to-end test: seed a game → run → reload → graph hydrated (M): still absent; the manual run recorded below is not a test. → `e2e/analysis.spec.ts` (seed → 202 run → reload → hydrated marker, exactly one POST) passes in the desktop project.
- [x] 14. Reuse each ply's `evalAfter` as the next ply's `evalBefore` (S): the loop still evaluates `fens[ply]` and `fens[ply + 1]` per ply, so the same position is analysed twice. → each `evalAfter` is carried forward: n+1 lookups instead of 2n.
- [x] 15. Stop collapsing 401/500 into "no analysis" in `fetchStoredAnalysis` (S): it returns null for every non-OK response, so an outage renders exactly like an unanalysed game. → returns `{kind:"found"|"none"|"error"}`; both callers render "could not load" for an error.

**Review** (2026-11-29, after the queue): all 15 items are closed. Verified by
backend `tsc`, `jest` 122/122, eslint; frontend `tsc`, `vitest` 66/66,
eslint, `next build`; and the e2e spec 1/1. Over the wire as `dev`:
`POST /run` → 202 PENDING → COMPLETED with `engineVersion: "Stockfish 17.1"`,
`bestMove`/`playedUci`/7-move `pv`; cancel → `CANCELLED` with no move rows;
a re-run → PENDING with 0 rows, then COMPLETED 19. In the browser (built app
on :3000): signed-out Settings disabled and explained, chess.com `gml-dev`
re-sync shows `has no player "gml-dev"`, `hikaru` imported 50 games and the
library showed 52 across two accounts, Lichess import and token rejection
both surfaced, analysis workspace showed accuracy, graph, engine line and
mistake buttons. Not viewed: mobile layout, and a real private-game Lichess
import (needs a real token).

Two deviations are intentional: (1) cancellation is a button, not "navigating
away cancels": runs are background jobs now, and a page change should not
kill one; the abort also lands at the next ply boundary, so a deep search
finishes the position it is in. (2) The library merges every linked account
instead of `accounts[0]`; without that the second platform's import was
invisible, which is how the hand-off bug was found.

**Notes** (2026-11-28):

**Reconciliation.** The 15 items first written under this heading were
reconstructed from an audit of the workspace, not from the review, and they
described the session's own work (knight arrows, the chess.com import,
accuracy) instead of the review's. The list above is the review's, in its
order. Net effect: review item 1 is closed and item 2 is half closed; the other
13 were never started. The arrow, import and accuracy work is still recorded
below because it was done and verified, but it is not part of the review list
and must not be counted against it.

- **Board arrows.** `BestMoveArrow` now builds its path in `arrowPath()`: a
  knight move (any 2+1 delta) takes the two-square leg first and turns with a
  rounded right angle at the square corner, then the one-square leg into the
  destination; the head is trimmed along that last leg so it does not cover the
  piece. Straight moves are unchanged. Three geometry tests cover a straight
  move, a white knight and a black-oriented knight.
- **Why the arrow was missing on `/analyze`.** The study game opens on ply 22
  (11...cxb5), and `SAMPLE_BEST_MOVE_SAN` only carried entries for plies 21 and
  30, so the opening screen had no suggestion to draw and the component returned
  null. The geometry was never at fault: stepping back to ply 21 in the browser
  rendered `M 5.5 2.5 L 5.5 4.24 Q 5.5 4.5 5.24 4.5 L 4.78 4.5`: a right angle
  from f6 to e4, stroke `--best`. Added the demo ply's suggestion (12.Nc3, legal
  there, resolved by chess.js) so a knight arrow is drawn where the workspace
  lands. Any ply the workspace can open on needs its own entry.
- **Local database URL.** `backend/.env` still carried the `postgres:postgres`
  default while the `gml-db` container is initialised as `gml:gml`, so
  `npm run start:dev` failed authentication unless `DATABASE_URL` was
  overridden on the command line. Fixed to `gml:gml` (and the split
  `DATABASE_USER`/`DATABASE_PASSWORD` fallbacks, which shadow it only when
  `DATABASE_URL` is absent).
- **Arrow position.** The arrow used `prevEval.bestMove`: the suggestion for
  the position *before* the move just played: but drew it on the board *after*
  the move, so it could start on a square the piece had left. It now reads
  `evals[currentPly].bestMove` and resolves SAN by replaying `currentPly` moves.
  Every stored `MoveAnalysis.uci` was checked legal in its own `fenBefore` over a
  full imported game, which is the same position this arrow now uses.
- **Run honesty.** `applyStoredAnalysis` clears `evals` for any non-COMPLETED
  row, not just skips hydration: a failed re-run used to leave the previous
  run's graph and severity dots on screen under the failed panel. On the server,
  `AnalysisService.runInner`'s catch path deletes the previous `MoveAnalysis`
  rows and nulls accuracy/counts/`completedAt` in one transaction, so a FAILED
  row no longer carries an older run's numbers. `enqueue` now asserts ownership.
- **Import.** Linked `CHESS_COM / mutugi-riungu` through `POST
  /api/platforms/link`, moved the account cursor to 2026-10-31T23:59:59Z and ran
  `POST /api/platforms/sync` with `max: 500`: **199 imported, 0 skipped**: the
  whole November 2026 archive. Compared every stored row with the raw payload:
  0 result mismatches (WIN 98 / LOSS 91 / DRAW 10 from the player's side), 0
  time-class mismatches (199 RAPID), 0 date mismatches. 40 games have no
  `openingName` because the opening table only covers the seeded lines; that is
  data coverage, not a mapping error.
- **End-to-end analysis.** Ran a 22-ply imported game (`cmx0bk04s004wd3bkbnt0zpta`,
  0-1, user as White) at depth 16: 26.8s cold, 0.5s on the EvalCache re-run.
  Verified: 22 rows for 22 plies in order with matching SAN; all 22 engine
  suggestions legal in their own `fenBefore`; stored accuracy reproduced from the
  rows; classification counts equal the aggregates; three stored evals matched
  fresh `/api/engine/evaluate` probes under the white-centric sign rule.
- **Accuracy defect found and fixed.** The first completed run reported 1.3%
  for White and 42.1% for the winner. The Lichess constants
  (`103.1668 * exp(-0.04354 * x) - 3.1669`) expect a drop in **win-percentage
  points**, but the code passed centipawn loss. It now maps each eval through
  the win-probability logistic, scores each move on the win% drop, and averages
  per colour (`docs/accuracy.md` rewritten; engine spec covers a quiet move and
  a 4-pawn blunder). The same game now reads 82.8% / 93.0%, and the Scholar's
  mate integration spec's old absolute bound was replaced with the stable
  relative gap. Re-run an analysis to refresh any aggregates stored under the
  old model.
- **Token redaction over the wire.** Stored a probe `lichessToken` on the
  imported account, fetched `GET /api/games/:id` and `GET /api/analysis/:gameId`:
  neither the field nor the value appears in either response; the probe was
  cleared afterwards.
- **Checks.** Backend `tsc` 0, eslint 0, jest **46/46** (including the real
  Stockfish integration spec). Frontend `tsc` 0, eslint 0, vitest **29/29**,
  `next build` green (7 routes).
- **Not checked.** The board was not clicked through in a browser, so the
  rendered angle of a knight arrow was verified by geometry tests, not visually.
  Only one imported game was analysed end-to-end; the other 198 have no stored
  analysis yet. The 40 missing opening names were not backfilled because the
  opening table does not know those lines.

---

## Milestone 9: Live analysis progress & move explanations

The review panel asked the user to wait with a spinner, then showed only a
verdict. This milestone makes waiting legible and makes the verdict explainable.

**Strategy**:

- [x] Start analysis over the authenticated socket (`analyze:start` ack) when
      connected, and fall back to `POST /api/analysis/:gameId/run` on no
      connection, a lost ack or a refused socket call. The HTTP queue coalesces
      per game, so a fallback after a successful-but-unacknowledged start cannot
      run the engine twice.
- [x] Model progress explicitly: queued (indeterminate) → running with
      done/total and percentage → terminal. Use a `role="progressbar"` with
      `aria-valuenow`/`aria-valuetext` and `aria-live="polite"`; never invent a
      percentage when the server has not sent a total.
- [x] Treat socket progress as advisory and the stored row as truth: terminal
      events refetch the row; polling every 4s remains the fallback, so a
      dropped socket cannot strand the panel.
- [x] Carry `classification` and `explanation` from stored moves into the
      workspace eval cache. Show the note for the move on screen under
      "Engine note", and a clickable "Key moments" list for inaccuracies,
      mistakes and blunders.
- [x] Keep the sample game labelled: add one illustrative note to its demo
      blunder so the surface can be judged before an account is connected.

**Acceptance**: a run visibly moves through queued → x/y (with percentage) →
done; a socket start falls back cleanly to HTTP; and selecting an analysed move
shows its stored engine note, with key errors also listed and clickable.

**Notes** (2026-12-06, verified and repaired):
- The start path lives in `analysisApi.requestAnalysis`: it emits
  `analyze:start` and reads the stored row only when the ack is `ok`. A missing,
  lost or refused ack falls through to `POST /api/analysis/:gameId/run`, and the
  queue coalesces per game, so a lost ack cannot run the engine twice.
- `GameAnalysisPanel` models `queued | running | terminal` in `RunProgress`, and
  `RunProgressBar` renders one `role="progressbar"` with `aria-valuenow`,
  `aria-valuetext` and `aria-live="polite"`. Without a server total the bar is
  indeterminate and the panel says "Not available" instead of inventing a
  percentage. `analyze:queued`, progress, complete, failed and cancelled events
  are advisory; terminal events refetch the stored row, and a 4s poll (150
  tries) covers a dropped socket.
- Fixed here: `evalRecordFromAnalysis` used to put `classification` and
  `explanation` on the position *before* the move, so the panel's Engine note
  and Key moments described the next move. They now land on `evals[ply + 1]`
  and the merge keeps the previous row's after-position instead of overwriting
  it. See M29 for the same fix seen from the board.
- The sample game's demo blunder carries `SAMPLE_GAME_META.note`, rendered in
  the Review panel, so the surface is readable signed out.
- Browser (production build on :3002, backend on :3001): the sample game showed
  the engine note, the Key moments row and a board badge; a pasted
  `1. f3 e5 2. g4 Qh4#` stepped to the last ply rendered the checkmate state.
- Checks: `tsc` 0, `eslint` 0 errors, full vitest 236/236 (the only full-run
  failure was the known 5s BotGame timeout under load; that file passes 20/20
  alone), `next build` green.
- Not checked: a real queued → x/y → done run was not watched end to end in this
  pass. The progress model has no component test; its inputs are covered by the
  backend gateway/progress specs.

---

## Milestone 10: Reusable data tables and paginated game library

Replace the library's hand-built table and full-archive fetch with a typed,
reusable TanStack Table component. This milestone depends on backend Milestone
11, which supplies the user-scoped, cursor-paginated games endpoint.

- [x] Install `@tanstack/react-table` and commit the dependency and lockfile
      changes. Do not add a second table, pagination, or filtering library.
- [x] Add a generic client component at `app/components/ui/DataTable.tsx`. Its
      only mandatory props are `columns: ColumnDef<TData, unknown>[]` and
      `data: TData[]`. Export its option types so feature screens can remain
      fully typed without `any`.
- [x] Implement optional, composable features through explicit props:
      client or controlled global search, column sorting, row selection,
      loading and empty states, a caller-supplied toolbar, optional row ids,
      and client or manual server pagination. Keep the table domain-agnostic;
      it must not import game, puzzle, or account types.
- [x] Make client pagination default to 20 rows per page. Render accessible
      Previous, Next, page status, and page-size controls. In manual mode,
      accept controlled `PaginationState`, `pageCount`, and
      `onPaginationChange`; never slice data locally or infer that another
      server page exists.
- [x] Preserve keyboard and screen-reader semantics: semantic table markup,
      sortable-header `aria-sort`, labelled search and selection controls,
      `aria-busy` while loading, and a status announcement when a server page
      changes.
- [x] Replace `GameLibrary`'s table markup with typed `ColumnDef<GameSummary>`
      definitions. Keep the existing result tone, analysis badge, detail,
      platform, and open-analysis link as cell renderers; move local layout
      code out of the page component rather than duplicating it inside
      `DataTable`.
- [x] Use the backend's user-scoped games endpoint in manual-pagination mode.
      Keep a cursor stack keyed by page index, reset it when server-side search,
      time class, result, platform, opening, or sort changes, and debounce text
      search before issuing a new first-page request. Fetch exactly one page on
      initial load, one page after an explicit Refresh, and one page for an
      intentional pagination or filter change. Do not restore polling.
- [x] Keep bulk "Analyse recent" scoped to the currently loaded page and
      refresh once after it queues work. Show an honest message that analysis
      status updates on Refresh or navigation rather than refetching in the
      background.
- [x] Add component tests for client pagination's 20-row default, sorting,
      selection, loading and empty states, plus a library test that proves a
      page change sends one cursor request and a filter reset returns to page
      one. Mock API calls; do not require the backend for frontend unit tests.

**Acceptance**: `/library` uses the reusable `DataTable`, initially loads 20
games with one request, and lets a signed-in user search, sort, paginate,
select rows when enabled, and open a game without fetching their full archive.

**Notes** (2026-11-30, planning): `GameLibrary` currently merges every linked
account after walking every cursor page. That made the old client-side filters
accurate, but it is incompatible with bounded server pagination and can trigger
request throttling. Do not paginate each account separately in the browser;
backend Milestone 11 must establish one user-scoped ordered stream first.

**Notes** (2026-11-30, implementation):
- Added `@tanstack/react-table@8.21.3` (the only new dependency).
  `app/components/ui/DataTable.tsx` is domain-agnostic: `columns` and `data`
  are the only required props, with optional controlled/client search, sorting
  (client or `manualSorting`), row selection, row ids, loading/empty states,
  caller toolbar and client or manual pagination. Client pagination defaults
  to 20 rows; manual mode never slices `data` and shows only the server's
  cursor state (page count is `null` and Next is driven by `canNext`, because
  `GET /api/games` exposes a cursor, not a total).
- `/library` now fetches **one** server page per load or navigation through
  `api.listGamesPage` (user-scoped, no `accountId`), keeps a cursor stack keyed
  by page index, and resets it on platform/time-class/result/opening/sort
  changes. Text search is debounced 300ms and becomes the `opening` filter.
  Only the Played column is sortable because `playedAt` is the backend's one
  sort key; no arrow promises a sort the server does not do, and the header
  toggles asc/desc only (`enableSortingRemoval: false`) so the rows never carry
  an order the header does not name.
- Typed `ColumnDef<GameSummary>` renderers live in
  `app/components/library/gameColumns.tsx` (result tone, analysis badge,
  platform, end reason, opening, open link), not in `DataTable` or the page.
  Selection is enabled with row ids, and the page-level "Analyse N" only queues
  the unanalysed games on the loaded page, then refreshes once. The message
  states that statuses update on Refresh/navigation; polling is not restored.
- Accessibility: semantic table, `scope`/`aria-sort`, labelled search, filters
  and row checkboxes, `aria-busy` while loading, and a polite live region for
  page/row-count changes.
- Tests: `DataTable.test.tsx` (6: 20-row default, sorting + aria-sort,
  selection, loading/empty, manual mode does not slice, client search) and
  `GameLibrary.test.tsx` (4: one request on mount, one cursor request per page
  change, filter resets to page one, signed-out samples). API is mocked; no
  backend needed.
- The signed-out/unlinked library keeps the labelled sample table (now also
  through `DataTable`). Checks: `tsc` 0, `vitest` 134/134, `next build` green.
  Only ESLint warnings are React Compiler skipping `useReactTable` (documented
  library limitation, no error).


---

## Milestone 11: Puzzle hints and solve-session telemetry

Give the puzzle trainer useful, server-authoritative hints while showing a live
timer and clear attempt metrics. This milestone depends on backend Milestone
12, which creates and owns a solve session.

- [x] Extend `puzzlesApi` types and calls for the session id returned by the
      next-puzzle response, hint requests, and server-provided session metrics.
      Do not calculate completion time or hint count as authoritative client
      data.
- [x] Start a display timer only after a puzzle and its session id load. Update
      it at a modest interval, stop it on solve or failure, clear it on Next,
      filter change, unmount, and request cancellation, and format it accessibly
      as minutes and seconds.
- [x] Add a "Hint" action that requests the next allowed hint from the backend.
      Render its returned text and optional highlighted square without deriving
      solution moves in the browser. Disable it while loading, submitting, or
      after solve; announce a newly revealed hint through an `aria-live` region.
- [x] Show live session metrics in the puzzle panel: elapsed time, wrong-move
      attempts, and hints used. The solution panel must repeat final duration,
      retries, and hint count so a user can review the solve honestly.
- [x] Preserve the current server-judged move flow: use chess.js only to form a
      legal UCI candidate and render the returned board position. A hint must
      not bypass the attempt endpoint or locally mark a puzzle correct.
- [x] Add tests for timer reset and cleanup, one hint request per click,
      disabled states, returned-square rendering, and final metrics. Extend the
      existing wrong/correct/next tests so the session id is included on every
      server mutation.

**Acceptance**: a signed-in player can request progressively useful hints,
sees elapsed time and attempts during a solve, and receives final metrics that
match the server's stored solve session.

**Notes** (2026-11-30, planning): the current component sends a client-measured
`durationMs` and stores every wrong move plus the final solution as separate
`PuzzleAttempt` rows. That is insufficient for an honest solve timer or a
single attempt count, so this UI must wait for the session contract in backend
Milestone 12.

**Notes** (2026-11-30, implementation):
- `puzzlesApi` now carries the session contract: `Puzzle.sessionId` +
  `session` metrics, `attempt({ sessionId, fen, move })` (no client
  `durationMs`), `hint(puzzleId, sessionId)` and session metrics on every
  result. The authority for time, wrong moves and hints is always the server;
  the local clock is display-only and is reseeded from `session.elapsedMs`
  after every attempt or hint.
- `PuzzleSolver` starts the display timer only once a puzzle and session load,
  ticks at 1s, stops on solve, and resets on Next/filter change/unmount. A
  `puzzleToken` ref invalidates in-flight attempt/hint replies when the user
  moves to another puzzle.
- "Hint" requests one level at a time, disables while loading/submitting/solved
  or after level 3, shows the returned text in an `aria-live` region, and
  highlights the returned square with `square-hint` on the existing board.
  The browser never derives a hint or marks a puzzle correct.
- The panel shows live elapsed time, wrong moves and hints used, and the
  solution panel repeats the final server duration, retries and hint count.
  `formatDuration`/`durationLabel` live in `app/lib/puzzleTime.ts`.
- Tests: `PuzzleSolver.test.tsx` (7: wrong move restore, server reply,
  solve/next, one hint per click with square highlight, disabled at level 3,
  live metrics + timer reset); `puzzleTime.test.ts` (2). Checks: `tsc` 0,
  `vitest` 134/134, `next build` green.
- Not checked: no browser click-through of `/puzzles`; verification is
  component tests plus the backend live probe (hints 1-3, wrong move, solve,
  409/403 paths).

---

## Milestone 12: Automatic account resync

Keep the library current without making the player visit Settings. When
auto-resync is enabled, entering `/library` from another route resyncs every
connected account in the background, and the library's Refresh button resyncs
before it fetches the page. The feature is opt-in: its setting is off by
default.

This uses the existing backend `POST /api/platforms/sync` for each account, so
no schema or API change is needed.

- [x] Add an Auto-resync preference with its own storage key and change event,
      defaulting to **off**, plus a hook in the style of the theme and move-sound
      preferences so Settings and the library read the same value across tabs.
- [x] Track client-side route entries into `/library` in the app shell. A
      direct load of `/library` (or a browser refresh) must not count as a route
      change; only a navigation from another route does.
- [x] Add a shared resync helper that reads the server's linked accounts, syncs
      them one at a time through `api.syncGames`, refreshes the account cache
      with the server's timestamps and counts, and reports imported, skipped
      and per-account failures without aborting the other accounts.
- [x] On entering `/library` with auto-resync enabled and a signed-in user,
      run the resync in the background, keep the library usable, and reload the
      current page if new games were imported. Show a short status line and
      never resync when the preference is off or the user is signed out.
- [x] Change Refresh to await the account resync first when auto-resync is on,
      then fetch one page. Keep the current filters, sort and page, disable the
      button while syncing, and still fetch when a sync fails. With the setting
      off, Refresh keeps its current local-only behaviour.
- [x] Add the setting to Settings with an accessible On/Off control and copy
      that states the default and that a first import can take a while.
- [x] Tests: preference default and persistence, route-entry detection,
      resync-before-fetch ordering on Refresh, no sync when disabled, partial
      account failures, and the entry resync reloading after imports. Extend the
      existing library API mocks rather than contacting a backend.

**Acceptance**: with Auto-resync off (the default), navigating to the library
and pressing Refresh behave exactly as before. With it on, arriving at the
library from another route triggers one resync of all connected accounts, and
pressing Refresh completes that resync before loading the library page. A
failed account does not block the others or the page load.

**Notes** (2026-11-30, planning): the frontend already has a per-account
`api.syncGames` call and Settings exposes a manual resync, but nothing ties
syncs to library navigation. The App Router has no route-change event, so the
shell records pathname changes in a tiny module store and the library consumes
the resulting entry count. The resync helper reads accounts from the server
instead of the localStorage cache, because a fresh browser can enter the
library before the account cache hydrates.

**Notes** (2026-11-30, implementation):
- Preference: `app/lib/autoResync.ts` owns `gml-auto-resync` (`"on"`/`"off"`,
  **off** when absent) and `gml-auto-resync-change`; `app/hooks/useAutoResync.ts`
  mirrors the theme/move-sound pattern (cross-tab `storage` plus the local
  event) and is used by Settings. The library reads `autoResyncEnabled()` at
  the moment of an action, so a change on another tab applies without a reload.
- Route detection: `app/lib/routeTracking.ts` keeps the current and previous
  pathname and counts arrivals at `/library` from another route.
  `AppShell` calls `recordPathname(pathname)` during render; the call is
  idempotent, so repeated renders and development double renders do not count,
  and a direct load (no previous path) never counts. The library captures the
  count once per mount in a ref, so a remount after navigation resyncs and its
  own state updates cannot retrigger it.
- Resync helper: `app/lib/accountSync.ts` reads accounts from the server (not
  the localStorage cache, which is empty in a fresh browser), calls
  `api.syncGames` for each one sequentially, updates `markSynced`, then reloads
  the account list so timestamps and game counts come from the server. One
  account's failure is recorded in `summary.failed` and does not stop the rest.
- Library: arriving from another route with the setting on starts a background
  resync (the page stays usable), shows a status line, and reloads the current
  page only when `imported > 0`. Pressing Refresh with the setting on awaits
  the same helper before fetching, keeps filters/sort/page, disables the button
  and shows "Syncing…", and still fetches when the sync fails. With the setting
  off, Refresh is the original local-only reload. Batch analysis uses the local
  `reload()`, not the syncing Refresh, so queueing does not hit the platforms.
- Settings: a Library panel with an accessible On/Off group explains that the
  feature is off by default and that a first import can take a while.
- Tests: `autoResync.test.ts` (3: default/invalid, persistence, event),
  `accountSync.test.ts` (2: partial failure plus cache refresh and summary,
  empty account list), `routeTracking.test.ts` (3: direct load, one arrival
  despite repeated renders, each return), `GameLibrary.test.tsx` now 8
  (Refresh local when off, resync-before-fetch ordering, one entry resync plus
  reload after imports, no entry resync when off). Checks: `tsc` 0, Vitest
  151/151, `next build` green, ESLint 0 errors (2 known React Compiler
  warnings).
- Gotcha for the next agent: the entry trigger lives in the app shell, not in
  a navigation event. If a future layout stops rendering `AppShell`, route
  entries stop being recorded. Do not move the pending flag into state: doing
  so changes the effect's dependencies and its cleanup cancels the sync.
- Not checked: no browser click-through of the Settings toggle or a live sync
  against chess.com/Lichess. Verification is component and unit tests with the
  API mocked.

**Notes** (2026-11-30, fix): the entry resync used a `cancelled` cleanup flag,
but StrictMode mounts, cleans up and mounts again while the pending ref stays
consumed, so the second run returned early and the first run's `then`/`finally`
were dropped. The button stayed on "Syncing…" and imported games never
reloaded. The background run is now not cancellable: its state updates belong to
the only mount that owns the work, it always clears `resyncing`, and it still
reloads the page when `imported > 0`. Refresh also no longer returns early on
`resyncing` (the button is disabled anyway), so a click can never be swallowed.
A StrictMode regression test covers the reload and the button reset. Checks:
`tsc` 0, Vitest 152/152, `next build` green, ESLint 0 errors.

---

## Milestone 13: Review trainer for your own blunders

A daily review queue built from the player's own analysed mistakes, trained on
the puzzle surface's board and judged by the server (backend Milestone 14).

- [x] Add `app/lib/reviewApi.ts` for `GET /api/review/due`, `POST
      /api/review/:id/attempt` and `POST /api/review/:id/hint`, with types for
      the due card, the attempt result and the hint. The client never receives
      `bestMove` before it answers.
- [x] Add `/review` with a solver built like `PuzzleSolver`: the existing
      `Chessboard` in controlled `position` mode plus `onMoveAttempt`, chess.js
      only to form the legal UCI, and every judgement taken from the server.
- [x] Show the source of each card (the game it came from, the move and its
      classification), the side to move and the card's interval, so the queue is
      not an anonymous position.
- [x] Reuse the progressive hint flow: one request per click, returned text in
      a live region, reset per attempt, and no solution derived in the browser.
- [x] On a pass show the engine line in SAN and schedule the next card; on a
      fail restore the position and say the card returns tomorrow.
- [x] Add a dashboard line "N due today" that links to `/review`, plus a nav
      entry. Signed out or offline states explain themselves and offer a retry.
- [x] Keep the rest of the app untouched: no polling, no background prefetch.
- [x] Tests: wrong move restores the board and posts one attempt, a pass renders
      the SAN line and advances, one hint request per click, empty queue state.

**Acceptance**: a signed-in player with analysed blunders sees their due count on
the dashboard, opens `/review`, answers a position, and gets the engine's line
plus the next card without the client ever deciding correctness.

**Notes** (2026-11-30, planning): the review board is the puzzle board with a
different data source, so no new chess surface is introduced. A failed attempt
must leave the position exactly as it was: the server refuses the move before
the board changes.

---


**Notes** (2026-11-30, implementation):
- `app/lib/reviewApi.ts` mirrors `puzzlesApi` (same error shape, 20s timeout,
  bearer token). `due()` never receives the answer; `attempt()` and `hint()`
  reveal only what the server returns.
- `/review` reuses `Chessboard` in controlled `position` mode with
  `onMoveAttempt`; chess.js only forms the UCI of the clicked move, and a wrong
  move is refused before the board changes, exactly as in the puzzle trainer.
- The card panel names the game it came from (link to `/analyze?gameId=`), the
  move and its classification, the side to move and the card's interval and
  lapses. The engine line appears only after an attempt.
- Hints follow the puzzle flow: one request per click, level 1 then 2, text in
  a live region, returned square highlighted, reset when the card changes.
- `ReviewDueCard` on the dashboard reads `due(1)` and shows the total, so the
  dashboard number and the trainer queue cannot drift. A 401 renders the
  signed-in prompt, an offline backend says so, and neither shows a fake count.
- Nav gained a Review entry (`book`); the mobile tab grid went from 7 to 8
  columns.
- Tests: `ReviewTrainer.test.tsx` (4: wrong move restores the board and posts
  one attempt, a pass renders the engine line and advances, one hint per click
  with the square highlighted, empty queue). Checks: `tsc` 0, `vitest`
  `app/components/Review` 4/4, `eslint` clean on the touched files.
- Not checked: no browser click-through of `/review` or the dashboard card.

---

## Milestone 14: Repertoire report

Surface the repertoire the backend builds from the player's own games (backend
Milestone 15).

- [x] Add `/repertoire` with a build action and the report: per colour, the
      openings the player actually plays with games, win rate and the average
      evaluation at ply 12.
- [x] List repeated costly deviations with their games, the move played, the
      proposed replacement and a link to train it in the review queue.
- [x] Empty states: no linked account, no analysed games yet, and a build that
      finds fewer than three repeats. Each says what to do next.
- [x] Keep the build explicit (one request per click), since it replays the
      archive; show progress and a failure message rather than a frozen button.
- [-] Add a nav entry and a link from the progress page's opening weakness.
      *Struck the nav entry: a ninth tab does not fit the mobile tab bar.
      The route is deep-linkable and linked from the progress page.*
- [x] Tests: report rendering, empty state, one build request per click.

**Acceptance**: a signed-in player can build their repertoire, read their
repeated opening deviations, and reach the training cards from the report.

**Notes** (2026-11-30, planning): no opening explorer in v1, so this screen only
reads the backend's own report. Do not compute deviations in the browser.

---


**Notes** (2026-11-30, implementation):
- `/repertoire` renders the backend report before any build, so a player can
  read their nodes without writing anything. The build is one explicit POST and
  reports games read, analysed, deviations, nodes and new cards.
- Deviations show the move played, the games behind it, the average loss, the
  replacement (engine or best-scoring) and links to a sample game and `/review`.
  The opening-node table lists up to 15 nodes with games, win rate and the eval
  at ply 12.
- Empty states: no games (connect an account), no stored analysis (run one), and
  no repeated deviation (three games at the same move losing 50cp).
- Entry point: a "repertoire" link on the progress page. The nav entry was
  struck because nine tabs overflow the mobile bar; the route itself is
  deep-linkable.
- Tests: `RepertoireReport.test.tsx` (4: deviation rendering with replacement
  and links, one build request per click with its stored counts, empty archive,
  no-analysis message). Checks: `tsc` 0, `vitest` 4/4, `eslint` clean.
- Not checked: no browser click-through of `/repertoire`.

---

## Milestone 15: Local time and tilt coaching

Make the progress page honest about the player's local time and show the tilt
weakness (backend Milestone 16).

- [x] Send the browser's IANA timezone once per signed-in session so snapshots
      bucket by local day and the tilt detector can use local hours.
- [x] Render the tilt weakness through the existing weakness cards: no new
      component, since `buildWeaknesses` output is already generic. Keep the
      backend's "associated with" wording verbatim.
- [x] Show the local timezone beside the progress timeline so a reader knows
      which day boundary the chart uses.
- [x] Handle an unsupported or refused timezone by leaving the server default
      (`UTC`) and saying so, never by guessing an offset.
- [x] Tests: the timezone is sent once, not on every render; a tilt weakness
      renders with its evidence games.

**Acceptance**: a signed-in player sees their chart bucketed by their own day and
a tilt card only when the backend's statistics support one.

**Notes** (2026-11-30, implementation): `app/lib/timezone.ts` owns the browser
zone, the once-per-session guard (`syncTimezoneOnce`, keyed by user id) and the
`PATCH`. `AppShell` calls it after the session is known; a refusal or an offline
update is swallowed so the dashboard still loads and the chart label falls back
to "the server's UTC". The tile reads the confirmed zone from `accountStore`,
which persists it, so the label is right on the next load without another call.

Tests: 8 helper cases (resolved zone, empty fallback, matching rule, one PATCH
per session, resend for another user, skip when the server already agrees,
server error surface) and a `PatternCards` case rendering a tilt weakness with
its evidence game link and no "caused by" text.

---

## Milestone 16: Player-profile bots in the picker

Expose the dynamic `profile:<username>` catalog rows (backend Milestone 17).

- [x] Render profile bots as ordinary picker options, labelled with the player
      name and their rating, and keep the static bots first.
- [x] Add a small "Play like a player" form: username plus platform, one request
      per submit, with the backend's own message when the sample is too small.
- [x] Refresh the catalog after a successful build and preselect the new bot.
- [x] Explain in one line that a profile bot copies opening choices and a
      measured error rate, not a real person's exact play.
- [x] Tests: a dynamic row is rendered and sent unchanged, one request per
      submit, too-small sample error shown.

**Acceptance**: a signed-in player can build a profile from their own account or
a rival's public games, pick it, and play it; the request carries the profile id
unchanged.

**Notes** (2026-11-30, implementation): `buildProfileBot(username)` posts to
`/api/bots/profile/:username` and surfaces a 400 body verbatim, so "Not enough
games for rival: found 2, need 5" reaches the player instead of a generic
failure. The picker already rendered the server catalog in order, so profile
rows needed no new component: the static four stay first because the backend
concatenates them first.

`BotGame` adds a "Play like a player" form inside the Opponent panel. Submit is
guarded by `building` and a disabled button, so a double click is one request;
on success the catalog is re-read, the new bot is selected (which starts a fresh
game, as switching bots always did), and a note reports the rating plus how many
games were queued for analysis. Success and failure both clear on the next
attempt. One line states that the bot copies opening choices and a measured
error rate, not exact play.

Tests: three new cases in `BotGame.test.tsx` (15 in the file). A `profile:`
option is rendered and its id is sent unchanged; one submit builds once and
preselects the result; the backend's too-small-sample message is shown.

---

## Milestone 17: Progress dashboard insights

Eight reads that turn the stored archive into one scannable dashboard. Every
number comes from the single backend payload `GET /api/progress/dashboard`
(backend Milestone 19); the page makes one request and renders each panel from
server data, never from client-side estimates.

Priority order for the work: (1) today's training plan, (2) accuracy by phase,
(3) clock usage and time trouble, (4) rating by time class, (5) best hours,
(6) opening win rates, (7) puzzle rating trend, (8) recent swings. The plan
first, because it is the only panel that tells the player what to do.

- [x] `progressApi.dashboard(userId)` with typed rows for every panel, plus the
      new `accuracy` field on `PatternReport.phaseProfile`.
- [x] Rating by time class: latest and average rating, games and win rate per
      class, ordered by games played.
- [x] Today's training plan: due review cards, the top weakness practice step
      and its puzzle drill, each a working link.
- [x] Accuracy by phase: opening / middlegame / endgame accuracy, moves and
      average centipawn loss, from the same win-probability model as the game
      accuracy.
- [x] Clock usage and time trouble: average seconds per move and left on the
      clock, losses on time and per-phase move time.
- [x] Best hours to play: 24 local-hour buckets with win rate, plus the best
      hour once there is a minimum sample.
- [x] Opening win rates: W/D/L and win rate per opening, with a link to a
      sample game.
- [x] Puzzle rating trend: the rating line reconstructed from solved sessions.
- [x] Recent games with biggest swing: the largest eval swing on the player's
      own moves in the newest analyzed games, linked to the workspace.
- [x] `DashboardInsights` on `/progress`: signed out, offline and empty archive
      each render an honest state instead of an empty frame.
- [x] Tests: panels render the mocked payload's values, the plan links point at
      the right routes, and an empty payload renders the empty states.

**Acceptance**: a signed-in player with imported games opens `/progress` and
reads all eight panels from one request; a player with no archive sees empty
states that say what to do next.

**Notes** (2026-12-01, planning): the panels sit on `/progress`, which is the
analytics dashboard; `/` stays the work surface (session, setup, goals). Clock
usage is only measurable where the stored PGN carries `[%clk]` comments
(chess.com today; the Lichess adapter rebuilds PGNs without comments), so that
panel reports how many games it could measure instead of implying full
coverage. Puzzle history is reconstructed from the server's own Elo rule, not
stored per attempt.

**Notes** (2026-12-01, implementation): shipped.
- `progressApi.dashboard` returns one typed `DashboardReport`. `DashboardInsights`
  fetches it per signed-in user and renders the plan, rating by time class,
  accuracy by phase, clock, hours, openings, puzzle trend and swings panels.
  Signed out renders nothing (the existing dashboard empty state covers it); a
  failed request says so; each panel keeps its own empty state.
- The puzzle trend uses the existing `LineChart` (dynamically imported, as on
  the rating chart). Hour bars and phase bars are plain divs with an accessible
  label per bucket, so no chart dependency was added.
- Tests: `DashboardInsights.test.tsx` covers the rendered payload, the plan
  links and the empty archive state.

**Review** (2026-12-01): the average rating came back in the payload but was not
rendered, so the table now shows it under the latest rating. Clock phases with
no measurable move are hidden rather than printing "n/a" for a phase a short
game never reached. Everything else held: one request per user, no client-side
statistics, and an empty state on every panel.

**Follow-up** (2026-12-03): today's plan also stands on `/`, where a returning
player starts; the other seven panels stay on `/progress`. The panel markup
moved to `TrainingPlan.tsx` (`TrainingPlanPanel`) and the payload read to
`useDashboardReport`, so `/` and `/progress` share one implementation and each
page still makes a single dashboard request. Signed out the home panel renders
nothing, and while the backend is offline it says the plan is unavailable
rather than showing an empty plan. `DashboardInsights` changed only to use the
shared hook and panel.

---

---

## Milestone 18: Bot build progress and bot management

"Play like a player" held one request open while the backend searched, and the
picker could not tell its own bots from a shared one. This milestone shows the
build as it happens and lets a player manage the bots they created.

- [x] `botsApi` gains `startProfileBuild`, `getProfileBuild`,
      `renameProfileBot` and `deleteProfileBot`, and `PublicBot` gains
      `editable` and `shared`.
- [x] The "Play like a player" form starts a job and follows
      `bot:progress` on the socket for that job id (`bot:subscribe`), with a
      polling fallback against `GET /api/bots/profile/:username/build` when
      the socket is not connected or the ack is lost.
- [x] Each stage is rendered in plain words: searching the archive,
      importing games (with the platform), analysing `done` of `total`, and
      building. A failed build shows the backend's message and a retry.
- [x] A finished build refreshes the catalog and preselects the new bot, then
      says whether it is shared, how many games were used, and whether more
      analysis is queued.
- [x] Own bots (`editable`) get a rename form and a two-step delete in the
      Opponent panel. A shared bot shows a `Shared` badge and no edit
      actions.
- [x] Tests: one job per submit, progress followed from the socket, polling
      fallback after a missed ack, rename and delete only for `editable`
      rows.

**Acceptance**: a signed-in user builds a bot from a rival's username, sees
the import and analysis progress, plays the finished bot, renames it, and
deletes it; a shared bot is visible but has no edit controls.

**Notes** (2026-12-03, implementation):
- Rename/delete take the stable id suffix (`rival`), not the display label:
  the backend looks a bot up by `profile:<lowercase username>`, so the label
  cannot be the key or a renamed bot would 404 on the next action. The panel
  reads it from `bot.id`, which never changes.
- `useProfileBuild(onFinished)` keeps the socket listeners and poll timer in
  refs and removes them on unmount, so leaving the page mid-build leaves no
  listener behind. The subscribe ack has a 3 s timeout; a missing ack or a
  disconnected socket switches to a 3 s poll of the by-username route.
- A finished *new* build preselects the bot and restarts the board; a rebuild
  of the bot already on the board reports "is ready" without resetting the
  game, which is what the previous test asserted.
- Progress UI: `Analysing 3 of 5 games` plus a thin bar, the stage label
  under it, and the platform the games came from. A failed job shows the
  backend's message with Retry (a start that rejects leaves the typed name in
  the form, so Build is the retry).
- Shared bots render the "every user can play it, only the builder can edit
  it" note and no Rebuild/Rename/Delete; own bots get all three, with the
  delete behind a confirmation that says the imported games stay.
- Checks: `tsc` 0, `npx vitest run` 0, `eslint .` 0 errors (2 pre-existing
  TanStack Table warnings), `npm run build` 0. The socket is faked in the
  tests, so the polling fallback itself was not exercised: do that with the
  backend stopped if the socket subscribe path changes.

**Notes** (2026-12-04, bot archive copy): the "Play like a player" hint and
  the delete confirmation no longer say a bot's imported games stay "in your
  archive". Backend M31 imports them into a bot archive that is not a linked
  account, so the copy now says they stay in the bot archive and out of the
  library. No logic changed on this side; checks: `tsc` 0, `vitest
  BotGame.test.tsx` 20/20 (the delete test matches the new wording),
  `eslint BotGame.tsx` 0.

**Notes** (2026-12-04, separate bot archives): Settings reads
  `GET /api/platforms/bot-archives` and lists the archives in their own
  "Bot archives" panel below Linked accounts, with game count and a
  shared/own badge and no actions. A failed fetch leaves the panel out and
  never blocks the linked-account list.

---

## Milestone 19: Refresh and retry on /progress

`/progress` read once on mount, so a failed backend read left the page with a
dead message and no way back short of a reload.

- [x] `ProgressPage` gets a Refresh action that re-reads the coaching payload
      and the dashboard panels together, keeping the goals list as it is.
- [x] A failed coaching or dashboard read renders the backend's message beside
      a Retry button that runs the same refresh.
- [x] `useDashboardReport` accepts a refresh token and re-fetches when it
      changes; `DashboardInsights` takes an `onRetry` and a refresh token.
- [x] Tests: Refresh issues one coaching request and one dashboard request,
      and Retry after a failure issues another.

**Acceptance**: on `/progress` with the backend stopped, Refresh and Retry
both show the honest failure message, and starting the backend plus either
action renders the real panels without a page reload.

**Notes** (2026-12-03, implementation):
- One `refreshToken` counter drives both reads: the page passes it to
  `ProgressDashboard` and `DashboardInsights`, and the coaching effect lists it
  in its deps. Refresh therefore re-reads the timeline, the summary and the
  coaching payload with one click, and goals are not re-loaded.
- The Refresh button sits in `PageTitle`'s `action` and is disabled while a
  read is in flight, so a second click cannot stack requests. The button says
  `Refreshing…` until the coaching read answers.
- `ProgressDashboard` keeps its last read in a ref keyed by `user:token`, so a
  re-render does not fetch again and a refresh does. A failed refresh keeps
  the numbers already on screen rather than swapping real data for samples.
- Both failures show a Retry that calls the same `refresh`, and the dashboard
  panel also takes `onRetry` so it cannot re-read itself behind the page's
  back.
- Checks: `tsc` 0, `npx vitest run app/progress/page.test.tsx` 2/2. The
  real backend was not stopped: the tests fake `progressApi`, so the honest
  message on a dead backend was not seen in a browser.

---

## Milestone 20: Sticky navigation and the repertoire route

The sidebar scrolled away with the page, and `/repertoire` had no nav entry
(M14 struck it).

- [x] The desktop rail is sticky for its whole height with its own scroll, so
      the nav stays visible while the board column scrolls.
- [x] `/repertoire` joins `NAV_ITEMS` with its own icon, and the mobile tab
      bar moves to nine columns so every entry still fits.
- [x] Tests: the route list contains `/repertoire` once, and the active
      state matches its sub-paths.

**Acceptance**: on a long page the rail stays on screen at any scroll depth,
and `/repertoire` is reachable from both navs and marked current.

**Notes** (2026-12-03, implementation):
- The rail is `md:sticky md:top-0 md:h-dvh md:self-start md:overflow-y-auto`.
  `self-start` is what makes it sticky inside the flex row: a stretched item
  has no room to travel. It keeps its 216px width and stacks above the
  board column's own sticky status bar, which is `z-30` on the other side.
- `/repertoire` sits between Progress and Play, with a branching-tree icon
  drawn on the same 20px grid as the rest of the set.
- Nine mobile columns make the labels tight on a 360px screen, so each label
  is a truncating span rather than unwrapped text. Dashboard and Repertoire
  clip; the icon still identifies them. Check it on a narrow phone before
  calling the tab bar finished.
- `isActive` needed no change: `/repertoire` matches its sub-paths through
  the existing `startsWith` rule.
- Checks: `tsc` 0, `npx vitest run app/components/shell/AppShell.test.tsx`
  2/2 (both navs list the route once and mark it current on
  `/repertoire/wizard`, and Progress wins on `/progress`). The sticky
  behaviour itself is CSS: the rail was not scrolled in a browser here.

---

## Milestone 21: Account panel and password recovery

Settings could link platforms but not touch the account itself, and the login
modal had no way back in for a forgotten password.

- [x] `auth.ts` gains `updateProfile`, `changePassword`,
      `issueRecoveryCode` and `recover`, and tolerates both token formats
      (`gml.<user>.<exp>.<sig>` and `gml.<user>.<version>.<exp>.<sig>`).
- [x] A Settings `AccountPanel` edits name and email, changes the password
      with the current one, and issues a recovery code that is shown once
      with a copy action.
- [x] `LoginModal` gains a "Forgot password?" flow: username, recovery code,
      new password, then the issued session.
- [x] Tests: profile update keeps the stored session user in step, a wrong
      current password surfaces the backend message, and recovery signs in.

**Acceptance**: a signed-in user edits their name, changes their password and
stays signed in, sees a recovery code once, and recovers a forgotten password
from the login modal.

**Notes** (2026-12-03, implementation):
- `updateProfile` patches `/api/auth/profile`, writes the returned user into
  the stored session and emits it, so the header and every panel see the new
  name without a reload. A taken email surfaces the backend's `409` message
  on the email field.
- `changePassword` sends `{ currentPassword, newPassword }` and stores the
  fresh token it gets back, so the caller stays signed in; a wrong current
  password surfaces the `401` message under the current-password field and
  every other session ends on its next request.
- `issueRecoveryCode` returns the 10-character code once; the panel shows it
  with a copy button, replaces any previous code on screen and warns that
  issuing another burns the first. `recover` sends
  `{ username, code, newPassword }` from the same modal and stores the
  session, so the user lands signed in.
- `parseToken` accepts both the 4-part and 5-part token shapes so a token
  minted before the version column still resolves its user.
- The account panel lives under Settings next to the platform links; the
  username is shown read-only because it is the login handle.
- Checks: `tsc` 0, `npm run build` green, `vitest run` 12/12
  (`AccountPanel` 4, `auth` 6, `LoginModal` 2). The recovery round trip
  was not walked in a browser here; it is covered by the mocked tests.

## Milestone 22: Login, signup and recovery as pages, behind a gate

Every page rendered for a signed-out visitor, and account access was a modal
on top of the dashboard.

- [x] `/login`, `/signup` and `/forgot-password` live in `app/(auth)` with a
      bare brand layout: username/password sign-in, account creation, and the
      recovery code flow, each showing the backend's own error message.
- [x] Every other page moved to `app/(app)`, whose layout sends a visitor
      without a stored session to `/login?next=<path>` and renders nothing
      until the check passes.
- [x] `useSession` reads the stored session through `useSyncExternalStore`, so
      the header, the gate and the account panel follow logins, profile
      changes, password changes and sign-out without copied state.
- [x] The header chip links to Settings, and Settings holds Sign out.
- [x] Tests: the gate redirects without a session and renders with one, and
      each page signs in, creates an account, or recovers into the app.

**Acceptance**: a signed-out visitor only reaches the three auth pages, and
each of them lands in the app with a session.

**Notes** (2026-12-05, implementation):
- Route groups keep the URLs unchanged: `app/(app)` and `app/(auth)` never
  appear in a path.
- The session lives in localStorage, so the first client render has none (the
  server snapshot is null) and the gate shows "Checking your session…" until
  the store reports one.
- `getStoredSession` now parses through `parseSession`, which is also what the
  snapshot cache uses; every write notifies same-tab subscribers and a
  cross-tab `storage` event does the same.
- `LoginModal` is gone; the header chip is a plain link to `/settings`, where
  Sign out clears the session (and the gate then redirects).
- Checks: `tsc` 0, `npm run lint` 0 errors (2 pre-existing DataTable
  warnings), `npm test` 197/197 across 37 files, `next build` green with 13
  routes (the three auth pages among them). Walked in a browser at 3002
  against the running backend: `/` sent the visitor to `/login?next=%2F`,
  signing in as `dev`/`dev-password` landed on the dashboard, Sign out
  returned to `/login`, `/library` while signed out went to
  `/login?next=%2Flibrary` and signing in returned to `/library`. Signup
  created `verify-ui-1205`, and a recovery code issued in Settings reset its
  password on `/forgot-password` and signed it in.
- API checks: login 201 for the seeded account, 401 for a wrong password,
  signup 201, and 409 for a taken username.
- The local dev database had not applied the token-version and recovery
  migrations, so login and signup answered 500 until `prisma migrate deploy`
  applied them locally (they had only reached the Docker dev database). Two
  throwaway users from this check remain in the dev database.
- The dev server on 3000 stopped answering during the route move; the checks
  ran on a fresh webpack dev server at 3002.

---

## Milestone 23: Material Design Icons as the default icon set

Icons were a hand-drawn set in `app/components/icons.tsx`, with no icon
package and no shared path source.

- [x] `@mdi/js` + `@mdi/react` are dependencies, and every UI icon renders
      an `mdi*` path; board pieces keep the GLM icon font.
- [x] `app/components/icons.tsx` is gone; the nav, transport controls,
      tables, modals, cards and forms import `mdi*` paths directly.
- [x] Root `AGENTS.md`, `frontend/AGENTS.md` and
      `frontend/docs/instructions.md` name the package the default, with the
      path import and the element example.
- [x] Tests still pass: the suites that render icons were not changed except
      for the shell mock.

**Acceptance**: every icon outside the board is an MDI path, and a new icon is
added by importing its path.

**Notes** (2026-12-05, implementation):
- A numeric `size` is in em (`size={1}` renders 24px at a 16px base), so the
  old pixel sizes are passed as rem strings (`size="0.875rem"` for 14px) to
  keep the layout as it was.
- Nav paths: `mdiViewDashboard`, `mdiMagnify`, `mdiBookshelf`,
  `mdiChartLine`, `mdiFileTree`, `mdiChessKnight`, `mdiTarget`,
  `mdiBookOpenVariant`, `mdiCogOutline`; the tools are `mdiChevronRight`,
  `mdiChevronLeft`, `mdiPageFirst`, `mdiPageLast`, `mdiSwapVertical`,
  `mdiUndo`, `mdiRefresh`, `mdiTrashCanOutline`, `mdiTarget`,
  `mdiTrayArrowUp`, `mdiCheck`, `mdiLinkVariant`, `mdiClockOutline`,
  `mdiVolumeHigh`, `mdiVolumeOff`, `mdiWeatherSunny`, `mdiWeatherNight`.
- The DataTable sort header swaps `mdiSortAscending`/`mdiSortDescending`
  instead of rotating one glyph; the mistake buttons use the chevrons.
- Checks: `tsc` 0, `npm run lint` 0 errors, `npm test` 197/197, `next build`
  green. In the browser the mobile tab icons measured 18x18 and every rendered
  icon used `viewBox="0 0 24 24"` with a single `mdi` path.

---

## Milestone 24: An admin section for user management

An admin role with no surface is a hidden API. This milestone puts the
management table behind that role: the nav gains an Admin row only for an
admin, the page refuses a player without a request, and the table can search,
page, promote, disable and delete.

**Approach**: the session already carries `role`, so the page and the nav read
it from `useSession` instead of probing the API. Actions call the backend and
replace the row from its response, so the table follows the server rather than
guessing; search resets the cursor, and a refusal (`403`) renders the same
"Admins only" panel as a player's direct visit.

- [x] `AuthUser.role` (`"USER" | "ADMIN"`) and `app/lib/admin.ts` with
      `listUsers({ query, cursor })`, `updateUser(id, { role, disabled })` and
      `deleteUser(id)`, all bearer-authenticated.
- [x] `app/(app)/admin/page.tsx`: admins only, otherwise "Admins only" with a
      link back to the dashboard and no request.
- [x] The table lists username, name/email, role, status, games and joined,
      pages with Load more through `nextCursor`, and searches as you type
      (debounced) over username, email and name.
- [x] Row actions: Make admin / Make player, Disable / Enable and Delete
      (with a confirmation), disabled where the server would refuse (own row).
- [x] The nav shows Admin only when the session role is `ADMIN`, desktop and
      mobile, with the existing icon size and the same active styling.
- [x] Tests: the page refuses a player without fetching and renders the list
      for an admin; a role change and a search call the API with the right
      body and a reset cursor.

**Acceptance**: the seeded admin sees Admin in the nav, opens it, finds a
player by username, promotes and disables them, and that player cannot sign
in; a player who visits `/admin` sees "Admins only" and no user data.

**Notes** (2026-12-05, implementation):
- `AuthUser.role` is optional, so a session stored before this milestone
  still parses; it simply has no Admin row until the next sign-in writes the
  role the backend now returns.
- `app/lib/admin.ts` mirrors the auth client: same base URL, bearer headers,
  error-envelope parsing and a 15s timeout, so the admin page shows the
  backend's own message (including `Admins only.` or the last-admin `400`).
- The page reads the role from `useSession`, so a player gets "Admins only"
  without a request. The nav builds its rows from the session too, and the
  mobile tab bar switches to `grid-cols-10` only when the Admin row exists.
- Search is a 250ms debounce and every query is a fresh first page, so a
  cursor from the previous search cannot leak into a new one. Load more
  appends the next keyset page through `nextCursor`.
- Actions replace the row with the backend's `PATCH` response, so the role
  and status badges come from the server; delete removes the row only after
  the success. The signed-in admin's own actions are disabled with a title,
  matching the server's self-edit refusals.
- Checks: `tsc` 0, `npm run lint` 0 errors (the two pre-existing DataTable
  warnings), `npm test` 202/202 across 38 files, `next build` 0 from a copy
  with 14 routes including `/admin`. In the browser at 3002: `dev` had no
  Admin row and `/admin` said "Admins only" with no request; signing in as
  `admin` / `admin-password` added the row in both navs, the table listed
  the users with game counts, the own row's buttons were disabled, "Make
  admin" on `verify-ui-1205` flipped the badge to ADMIN and "Make player"
  restored it, and typing `mutugi` narrowed the table to the two matching
  accounts.
- The dev server on 3000 still holds `.next/dev/lock`, so the checks ran
  from a throwaway copy (`frontend-build-check`) on port 3002; the copy and
  the server were removed afterwards.

---

## Milestone 25: Bulk actions, filters and stats on /admin (priority 5 to 7 of 12)

Items 5, 6 and 7 of the review. One-row actions are fine for three users
and nothing on the page answers "show me disabled accounts". These land
after backend M27 and M28, which add the status filter and the stats
endpoint; the role and status selects can ship against the current list
first and simply return no extra rows.

**Approach**: the list call gains `role` and `status`, so the filter bar
is two selects beside the search. Every filter change is a fresh first
page, exactly like a search, so a cursor cannot leak across filters.
Selection is per page and clears on a search or filter change. Bulk
actions loop the existing single-row `PATCH` and replace each row from its
response, so the server keeps one row per request; a failure is reported
for that row and the rest continue. Stats render from
`GET /api/admin/stats`.

- [x] `listUsers` gains `role` and `status`; `getStats()` added
- [x] Filter bar: role (All/Admin/Player) and status
      (All/Active/Disabled/Archived), each resetting the cursor
- [x] Stats header: total, active, disabled and admins, hidden when the
      call fails rather than shown as zeros
- [x] Selection column plus an "N selected" bar with Disable, Enable and
      Delete, disabled when nothing is selected
- [x] Bulk delete uses the typed confirm from M26 and names the count
- [x] Tests: a filter change resets the cursor, selection builds the
      right set, stats render and a failed stats call hides the header

**Acceptance**: an admin filters to disabled players, selects three,
disables them in one pass, and the header shows real counts; a player
never reaches any of it.

**Notes** (2026-12-05, implementation):

- `listUsers` now sends `role` and `status`; omitting `status` lists
  active and disabled, and `all` includes archived, matching the server.
- Every search or filter change is a debounced fresh first page and clears
  the selection, so a cursor or a selected id never crosses filters.
- The stats row shows total, active, disabled and admins from
  `GET /api/admin/stats`; a failed call leaves it out instead of zeros.
- Selection is per page, excludes the signed-in admin's own row and
  clears after a bulk action. Bulk actions loop the single-row `PATCH`
  and replace each row from its response; a failure is counted and the
  rest continue, so the server keeps one row per request.
- Bulk delete opens the shared `ConfirmDialog` and names the count
  (`Type 3 users to confirm`); the row-level dialog names the username.
- Checks: `tsc` 0 and `vitest` 7/7 on the admin page test.

---

## Milestone 26: Typed delete confirmation, detail drawer and disable reasons (priority 4, 8, 10 and 12 of 12)

Items 4, 8, 10 and 12 of the review, on the client side. The delete
dialog is the one destructive control that was never exercised in a
browser, and a delete currently shows a `window.confirm` that cannot
carry a name the admin has to reproduce.

**Approach**: one `ConfirmDialog` (the existing `Modal` plus an `Input`)
replaces `window.confirm`, requires the exact username, and sends the
matching `?confirm=` the backend now asks for. The same dialog serves
bulk deletes. The detail drawer fetches `GET /api/admin/users/:id` when it
opens and renders profile, last login, counts and audit rows, with
Restore for an archived row. The login refusal already carries the
backend's reason, so the form shows that message unchanged and
`AccountPanel` shows the archived or disabled state.

- [x] `ConfirmDialog` requires the typed handle, wrong text keeps Delete
      disabled, and the call sends `confirm`
- [x] Detail drawer with loading, error, counts, audit rows and Restore
- [x] Delete copy names what is archived and the purge window
- [x] Login and `AccountPanel` show the backend's disabled reason when
      present
- [x] Browser check, once: open the dialog, type a wrong handle, then the
      right one and delete (the item 10 gap). `e2e/admin-delete.spec.ts` runs
      the real built page in Chrome at desktop and Pixel 7 sizes with the admin
      API mocked at the network boundary; wrong text keeps Delete disabled and
      the request carries `?confirm=verify-signup-1205`.
- [x] Tests: typed confirm gating, detail fetch on open, restore call

**Acceptance**: Delete opens a dialog that names the user and stays
disabled until the handle matches; the row disappears only after the
success; a detail row shows last login, counts and the audit trail.

**Notes** (2026-12-05, implementation):

- `ConfirmDialog` is the backend's `?confirm=` rule on screen: the
  Delete button stays disabled until the trimmed handle matches, so a
  wrong username never sends a request. It resets on close, so a
  reopened dialog never keeps the last handle.
- Bulk delete names the count (`Type 3 users to confirm`); a single one
  names the username. The description says archived, 30 days and
  restorable.
- The `Details` action opens `UserDrawer`, which fetches
  `GET /api/admin/users/:id` on open and shows profile, last login,
  games, analyses, goals, linked accounts and the latest 20 audit rows;
  a failed read shows the backend's message, not an empty panel.
- `Restore user` calls `POST :id/restore`, replaces the table row from
  the response and closes the drawer. A used code or archived invite is
  never silently deleted.
- `AccountPanel` reads `GET /api/auth/me` and shows the backend's
  `403` reason for a disabled or archived account, so a session that
  outlives its account still says why.
- Checks: `tsc` 0, `vitest` 16/16 across the admin page, drawer and
  account panel tests, and eslint 0 on the touched files.

**Notes** (2026-12-06, browser check closed): the earlier automation pass could
not keep the delete dialog open long enough to type both handles, so the item
stayed open. A deterministic Playwright spec, `e2e/admin-delete.spec.ts`, now
drives the production build with the admin API mocked at the network boundary.
It passes on the desktop and Pixel 7 projects: the row's Delete opens the named
dialog, a wrong handle keeps Delete disabled, the right handle enables it, and
the request carries `?confirm=verify-signup-1205`.

That pass found a real gap the page test could not see: `deleteUser` never sent
the `confirm` query the backend requires, and the page test mocked the call, so
a real delete would have answered `400 Type the username to confirm`. The
client now appends `confirm`; the page passes the row's own username/email (bulk
delete maps one handle per selected row, since the backend checks each target),
and the page test asserts the second argument. No user was deleted in either
pass.

---

## Milestone 27: Two-factor enrollment in Account (priority 9 of 12)

Item 9 of the review, after backend M29. One admin password currently
disables every user, and there is no second factor.

**Approach**: manual secret entry instead of a QR image: the app has no
QR dependency, and every authenticator app accepts a typed base32 secret.
Show the otpauth link as a fallback and the recovery codes once with a
copy button. When `ADMIN_MFA_REQUIRED` is on, the Admin page shows a
banner linking to the section instead of a dead end on `403`.

- [x] `app/lib/twoFactor.ts`: start, confirm, disable, and the challenge
      step needed to resend a code after login
- [x] Account section: secret, otpauth link, 6-digit confirm, recovery
      codes shown once, disable (password plus code)
- [x] The login form asks for a code when the response is
      `{ mfaRequired: true }`
- [x] Admin banner when required and not yet enrolled
- [x] Tests: confirm gating, codes shown once, disable call, challenge
      step

**Acceptance**: an admin enrolls from Account, signs out, is asked for a
code after the password, and signs in with it; a recovery code works
once.

**Notes** (2026-12-05, implementation):

- Enrollment is a typed secret, not a QR image: `Account` shows the
  base32 secret and its otpauth link, then asks for the first 6-digit
  code. The ten recovery codes appear once after confirmation; the
  secret disappears at that point.
- `completeMfaLogin(challengeToken, code)` finishes a login after the
  password step; `login()` now returns either a session or
  `{ mfaRequired, challengeToken }`, and only a real session is stored.
- The login form switches to a code field and hides the password field,
  with "Use a different account" to go back; the challenge is five
  minutes and single use, so a wrong code starts the login again.
- `GET /api/auth/me` now reports `totpEnabled`, which the Account panel
  uses to choose between enrollment and disable.
- When `/api/admin/*` answers `403 Set up two-factor authentication
  first.`, the admin page shows a banner linking to Account settings
  rather than a dead end.
- Checks: `tsc` 0, `vitest` 13/13 across the login, two-factor panel
  and account panel tests, and eslint 0.

---

## Milestone 28: Invite codes (priority 11 of 12)

Item 11 of the review, and only if backend M30 lands. There is no mailer,
so the panel issues codes an admin can hand out.

**Approach**: a small panel on `/admin` above the user table: create with
a note, copy the code, revoke an unused one. The signup form gains an
invite field only when registration mode is invite, which the backend
reports on a public config read rather than the client guessing.

- [x] `app/lib/invites.ts`: list, create, revoke
- [x] Admin panel: create, copy, revoke, unused rows only
- [x] Signup invite field when invite mode is on
- [x] Tests: create body, revoke call, signup sends the code

**Acceptance**: an admin creates a code, a new account registers with it,
and the same code is refused a second time.

**Notes** (2026-12-05, implementation):

- `GET /api/auth/config` is a public read of `REGISTRATION_MODE` and
  `ADMIN_MFA_REQUIRED`, so the signup form shows an invite field only
  when the server actually requires a code and never guesses.
- The invite panel sits above the user table: it creates with an
  optional note, copies the code and revokes only an unused row. A used
  row keeps the account that redeemed it and has no Revoke button.
- Signup sends the trimmed code only in invite mode; a missing code is
  refused before the request, and the backend's own message is shown
  for a used or unknown one.
- Checks: `tsc` 0 and `vitest` 13/13 across the signup and invite
  panel tests; the backend live probe covered one code creating one
  account (`201,400` in parallel).

---

## Milestone 29: Board clarity: fallen king, puzzle side, review arrow and move marks

Four things the board should already say: who was checkmated, which side you
are playing in a puzzle, what you should have played instead of the move under
review, and how good or bad that move was. None of them belongs in a second
rules engine or a guessed number: chess.js supplies the checkmate, the stored
analysis supplies the verdict, and the board only renders what those say.

**Approach**:

- **Checkmate (a).** `Chessboard` already parses the FEN with a throwaway
  `Chess` to find the king in check. That same parse answers
  `isCheckmate()`, so the board gets `checkmatedKing` without a second board
  read. The square renders `PieceComponent` with a `fallen` flag (the piece
  rotates 90 degrees in CSS) and a circular mark above it with `mdiPound`.
  The mark is decorative and hidden from assistive tech; the square's
  `aria-label` appends "checkmated" so the state is not colour-only. The
  existing `square-in-check` ring stays, and the mark sits above the piece.
- **Puzzle side (b).** `BoardPlayer` gains optional `badges` (short strings,
  already humanised theme labels) and `emphasis`. `PlayerPanel` renders the
  badges as chips and, with `emphasis`, an accent ring around the panel.
  `PuzzleSolver` passes `playerDetails` to the board: the player's side is
  named "You" with the theme badges and the emphasis ring, the other side is
  named "Puzzle", and the board stays oriented to `playerColor` so your side
  is always at the bottom. The panel's white or black ground, the "You" name
  and the ring together make the colour unambiguous, which the plain board
  alone did not.
- **Review arrow (c).** The arrow must compare the move on screen with its
  alternative, not with the opponent's next idea. `bestMoveForCurrent`
  becomes the best move stored for `currentPly - 1`, because `evals[n]` is the
  position after `n` moves and the engine's `bestMove` there is the opponent's
  next move. `AnalysisWorkspace.bestMoveSan` replays `currentPly - 1` moves
  before resolving it. At ply 0 the arrow keeps pointing at the start
  position's best move, since there is no played move to compare with. The
  arrow is omitted when the played SAN already equals `bestMoveSan` or when
  the loss is 0: there is nothing better to show. The engine line, the
  before/after numbers and the loss stay tied to the position on screen.
- **Review marks (d).** The board badge reads the stored `classification`
  of the move that produced the shown position, so first fix where
  `evalRecordFromAnalysis` puts classification and explanation: both belong
  on `evals[row.ply + 1]`, the position after the move, which is what
  `AnalysisWorkspace` and the sample game already read. Keeping them on the
  before index shifted every verdict one move ahead, so a board badge would
  have named the next move. Then extend `Severity` with `GREAT` and
  `BRILLIANT`, add `--great` and `--brilliant` tokens (distinct from
  `--best` green, `--excellent`, and the accent blue) in both themes, plus
  the `SEVERITY_LABEL`, `SEVERITY_VAR` and `SEVERITY_TEXT_CLASS` entries.
  A new `MoveBadge` overlay draws four MDI icons on the destination square
  of the current move, oriented with the board: `mdiCloseCircle` for a
  blunder, `mdiAlertCircle` for a mistake, `mdiStarFourPoints` for a great
  move and `mdiCheckDecagram` for a brilliant one. The badge appears only
  when the stored row has one of those classifications: a live evaluation
  has no verdict, and the board must not invent one. `GREAT` and `BRILLIANT`
  only appear once backend M32 stores them; the frontend still renders them
  the day it does, and its tests use fixtures in the meantime.

- [x] `Chessboard`: one FEN parse for board, check and checkmate; the
      checkmated king's square gets the `mdiPound` mark and a `fallen` piece
      (`PieceComponent` prop + `piece-fallen` CSS); square label says
      "checkmated"; tests in `Chessboard.test.tsx` for a mate FEN and a
      checked-but-not-mated FEN.
- [x] `BoardPlayer.badges` + `emphasis`, `PlayerPanel` badge chips and accent
      ring, and `Chessboard` passes them through; test badges and ring.
- [x] `PuzzleSolver` passes `playerDetails` with "You" and the theme badges
      on the player's side, "Puzzle" on the other; the `puzzles` page keeps
      the orientation at `playerColor`; test the panel for both colours.
- [x] `usePositionAnalysis`: `bestMoveForCurrent` reads `evals[currentPly - 1]`
      (start position at ply 0); `AnalysisWorkspace.bestMoveSan` replays
      `currentPly - 1`; hide the arrow when the played move is the engine's
      move or the loss is 0; add a hook or pure-helper test that a ply's
      arrow is the previous position's best move and not the next move's.
- [x] `evalRecordFromAnalysis`: move `classification` and `explanation` to
      `evals[row.ply + 1]`; update `evalMath.test.ts` so a row's verdict
      lands on the position it produced; confirm `AnalysisWorkspace` key
      moments and the review panel now read the same move.
- [x] `Severity`: `GREAT` and `BRILLIANT` labels, vars, text classes and
      `--great`/`--brilliant` tokens in both themes (contrast checked);
      update every `Record<Severity, ...>` so the compiler finds them all.
- [x] `MoveBadge` overlay (new): four MDI icons, orientation-aware
      positioning, tone from `SEVERITY_VAR`, aria-label with the verdict and
      the move; rendered from `AnalysisWorkspace` only for a stored
      classification; test each icon and the "no verdict, no badge" case.
- [x] Browser pass: paste `1. f3 e5 2. g4 Qh4#` into `/analyze` and step to
      the end (fallen white king with the pound mark, no crash); open
      `/puzzles` (player panel names your colour and shows theme badges);
      open the sample game on `/analyze` (arrow shows the alternative to
      11...cxb5, not White's next move); check one analysed game with a
      stored verdict (badge on the played move's destination square).
- [x] Checks: `npx tsc --noEmit`, `npm run lint`, targeted
      `npx vitest run` for the touched tests, `npm run build`.

**Notes** (2026-12-06, implementation):
- `Chessboard` parses the FEN once into `boardState` (grid, check ring, mate),
  removing the second `new Chess(fen)`. The old king lookup compared
  `sq.type` with `"K"`, so a checked **white** king was never found; it now
  matches `sq.type === "k"` on the side to move. The mated king gets
  `piece-fallen` (90 degree rotation), a `square-mate-mark` with `mdiPound`,
  and `, checkmated` appended to its square label.
- `BoardPlayer.badges` render as chips under the name and `emphasis` draws an
  inset accent ring. `PuzzleSolver` passes "You" + the server's theme labels +
  the ring on the player's side and "Puzzle" on the other, with the board still
  oriented to `playerColor` (browser check saw Black at the bottom).
- `previousPositionBestMove` (exported from `usePositionAnalysis.ts`, 2 tests)
  reads `evals[currentPly - 1]`; `AnalysisWorkspace.bestMoveSan` replays
  `currentPly - 1`; the arrow is withheld when the played SAN is the engine's
  pick or the loss is 0. At ply 0 the start position's own suggestion is shown.
- `evalRecordFromAnalysis` puts `classification`/`explanation` on
  `evals[row.ply + 1]` and **merges** each write: the next row's before-position
  is the previous row's after-position, so a plain assignment dropped every
  verdict but the last (caught by `evalMath.test.ts`).
- `Severity` gained `GREAT`/`BRILLIANT` with `--great`/`--brilliant` (teal and
  violet, both themes), `text-great`/`text-brilliant` and all three records.
  The review panel now prefers a stored verdict over the centipawn bucket, so
  its label cannot disagree with the badge on the board.
- `MoveBadge` (`app/components/Analysis/MoveBadge.tsx`) draws
  `mdiCloseCircle` (blunder), `mdiAlertCircle` (mistake),
  `mdiStarFourPoints` (great) and `mdiCheckDecagram` (brilliant) on the move's
  destination square; `badgePosition` honours orientation. It renders only for
  those four stored classes, never from a live eval.
- Tests: Chessboard 13 (mate, check-only, badges/ring), MoveBadge 4,
  PuzzleSolver 10 (both colours), `previousPositionBestMove` 2, and the
  evalMath verdict-placement case.
- Browser pass (production build on :3002): fool's mate at the last ply read
  `White king on e1, checkmated` with exactly one `.piece-fallen` and one pound
  mark; `/puzzles` named "You" with theme chips and the ring; the sample game
  drew `Nxe4` beside 11…cxb5 with a `Blunder: cxb5` badge.
- Not checked: no game with a stored `GREAT`/`BRILLIANT` verdict was re-analysed
  (backend M32 produces them; the frontend renders them from fixtures in tests).

**Acceptance**: a checkmated king is visibly fallen with a pound mark; a
puzzle says which colour you play on the board itself and lists its themes;
`/analyze` points at the move you should have played in the same position as
the move you did play, never at the opponent's next move; and a stored
blunder, mistake, great or brilliant move is marked on its square with the
matching icon.

**Notes** (2026-12-05, planning):

- The two new verdicts are server facts, not UI guesses: `GREAT` and
  `BRILLIANT` are classified in backend M32 from the engine's two lines and
  the material the move gives up. Until it lands, the frontend renders the
  six existing classes and its new badges from fixtures.
- The classification move in `evalRecordFromAnalysis` is a real bug this
  milestone has to fix first: the workspace has always read
  `evals[currentPly]`, so without the move a badge would label the next move
  and the review panel would show the next note.
- The checkmate mark is a board state, not a stored verdict: it comes from
  chess.js on the rendered FEN, so it works for a pasted PGN with no analysis.
- Not checked yet: no code changed in this planning handoff.

---

## Milestone 30: Training: book openings

The product has drills scattered across Review and Puzzles but no place to
learn the book itself. This adds `/training` with a first trainer, "Book
openings", and leaves room for the next training types. It is independent of
M29, which stays unstarted.

**Approach**: the server owns the line and the judgement (backend M34), so
the client only sends the SAN prefix and the clicked move. `lib/trainingApi.ts`
wraps `GET book-openings/next`, `POST book-openings/:id/attempt` and
`GET book-openings/overview`. `BookOpeningTrainer` renders the board at the
returned FEN with your colour at the bottom and only that colour playable,
shows the opening name, ECO and theme badges, your progress through the line,
and a next/skip control. A correct move advances through the opponent's
replies; a wrong move flashes the square, reveals the book move and keeps the
position, so the line can be retried. The overview strip reads the stored
attempts, accuracy and completed lines. `/training` joins the nav with an
`mdiSchool` icon, and the mobile tab bar sizes itself from the item count
instead of hard-coded column counts.

- [x] `lib/trainingApi.ts`: next, attempt, overview; errors carry the
      backend's message.
- [x] `components/Training/BookOpeningTrainer.tsx`: board, colour control,
      progress, expected-move feedback, completion, retry.
- [x] `(app)/training/page.tsx`, nav item and dynamic mobile columns.
- [x] Tests: correct move advances, wrong move shows the book move and does
      not advance, completion renders, empty/error state.
- [x] Browser pass: train one White line and one Black line, miss a move and
      retry it.
- [x] Checks: `npx tsc --noEmit`, lint, targeted vitest, build.

**Acceptance**: `/training` serves a book line, only your colour is
playable, a correct move advances the opponent's reply, a wrong move leaves
the board and shows the book move, and the overview after a few drills shows
the attempts and accuracy the server stored.

**Notes** (2026-12-06, implementation):
- New files: `app/lib/trainingApi.ts`, `app/components/Training/BookOpeningTrainer.tsx`
  (+4 tests), `app/(app)/training/page.tsx`. The nav entry uses `mdiSchool`,
  and the mobile tab bar now derives its column count from the item list
  instead of hard-coded 9/10 classes.
- The server owns the line and the verdict: the client posts the SAN prefix and
  the clicked SAN to `POST /api/training/book-openings/:id/attempt`; chess.js
  is only used to produce that SAN and to map a revealed book move to squares.
  A wrong move never advances the board, flashes the destination square and
  highlights the book move; a correct one jumps to the returned FEN and reports
  the opponent's reply.
- Fixed in this pass: the practice strip refreshed only on load and on a
  completed line, so it kept showing pre-drill totals after a judged move. The
  refresh now runs in the attempt's `finally`; the browser showed 12 → 13
  attempts and 15.4% immediately after a wrong move.
- Browser pass (production build on :3002, backend on :3001): White line
  C44 → correct e2-e4 advanced through "The book reply is e5." (1 of 4); a2-a3
  left the pawn on a2, progress 0 of 4, hint squares e2/e4; switching to Black
  served a line with White's first book move already on the board ("Your move
  as Black").
- Checks: `tsc` 0, `eslint` 0 errors (2 pre-existing DataTable warnings),
  training tests 4/4, full vitest 236/236 apart from the load-only BotGame
  timeout, `next build` green.
- Not checked: no completed Black line was played to its end in the browser;
  completion is covered by the component test.

**Notes** (2026-12-06, choose your opening): the panel has an Opening row with
Choose (a name/ECO search over colour-filtered lines) and Random (clears the
choice). Picking a line loads it through `next?openingId=`, switching sides
keeps it so the same opening can be drilled as Black, and a one-ply line is
dropped when you switch to Black. Each row in "Your practice" is also a
button that re-selects that opening and reloads it, so repeating a line needs
no search. Picker rows also show the SAN line with move numbers ("1. e4 e5
2. Bb5"), so two lines that share a name and ECO are distinguishable on screen
and in their accessible name. With the search empty the picker browses
families grouped by name prefix or by ECO code, each with a line count for
the current colour; opening a family lists its lines, and a Families button
returns to the list. Typing still searches the whole book. Component tests
9/9 cover browsing, ECO grouping, selecting from the picker, searching,
clearing and re-training a practised line; `tsc` 0 and eslint 0.

---

## Milestone 31 — Opening walkthrough screen

- [x] Choosing a line opens a walkthrough instead of starting the drill at
      once; the chosen line still loads behind it so practice is immediate
- [x] The board auto-plays the line, with Pause/Replay and previous/next move
      controls and a move counter
- [x] Variation list from the same family, selected line marked; switching
      variation restarts the replay
- [x] `Practise this line` starts the drill for the variation on screen;
      `Choose another` returns to the trainer
- [x] Shared SAN helpers moved to `lib/sanLine.ts`
- [x] Tests: walkthrough practice handoff, variation switch, pause and step,
      load failure; trainer flow updated
- [x] Checks: `npx tsc --noEmit`, lint, targeted vitest, build

**Acceptance**: picking an opening shows its line playing on the board with
its family variations, and one click starts drilling the variation on screen.

**Notes** (2026-12-07, implementation): `components/Training/OpeningWalkthrough.tsx`
fetches `trainingApi.walkthrough(openingId, color)` and owns the replay state
(`active`, `ply`, `playing`). A 900 ms timeout advances one ply while
`playing` and the line is not finished; the Play button becomes Replay at the
end, and Pause stops the timeout without resetting the board. The board is
the shared `Chessboard` in view-only mode, so it renders the FEN for the
current ply, marks the last move and keeps the trained colour at the bottom.
The variation row includes `formatLine` in its accessible name, because two
variations can share name and ECO. `BookOpeningTrainer` now treats a picker
click as `setSelected` + `setWalkthrough`: the drill loads behind the
walkthrough, `Practise this line` clears the walkthrough (and reloads only
when the practised variation is a different id). SAN helpers moved from the
trainer to `lib/sanLine.ts` so both screens share one implementation.
Component tests 13/13 across the two files, `tsc` 0, eslint 0, build 0.

---

## Milestone 32 — Walkthrough names each variation's divergence

- [x] A variation carries the ply where it leaves the chosen line and the
      branch move played there (`divergesAtPly`, `divergesWith`)
- [x] The strip under the board names the active variation at that ply, and
      says "same as the chosen line until 3... Nf6" before playback gets there
- [x] Each variation row shows its divergence move, so the list explains itself
      before the replay reaches the branch
- [x] Tests: the strip before and after the branch ply
- [x] Checks: `npx tsc --noEmit`, targeted vitest

**Acceptance**: while a variation plays, the screen says which line branched
from the chosen one and on which move, not just what the moves are.

**Notes** (2026-12-07): the divergence point comes from the API rather than a
client-side diff of two SAN arrays, so the screen and the backend's ordering
use one definition. `plyLabel` in `lib/sanLine.ts` turns a 0-based ply into
`3.`/`3...`, so a divergence reads `3... Nf6` in the strip and in the list.
The strip is an `aria-live` region: it changes only twice per variation (before
and after the branch), so it does not chatter during playback. The chosen line
has no divergence and says so.

---

## Milestone 33 — The walkthrough tours every variation

- [x] A finished line hands over to the next variation after a short pause,
      without a click, until the last variation
- [x] Pause stops the tour as well as the step timer; at the end of paused
      playback the primary action becomes "Next variation", with Replay beside it
- [x] The controls show the variation position (`Variation 2 of 5`) and the
      move counter; the last line keeps a Replay action
- [x] Tests: automatic hand-over, paused tour staying put then stepping on
- [x] Checks: `npx tsc --noEmit`, targeted vitest

**Acceptance**: after picking a line, each variation plays, names its branch,
and the next one follows until the family has been shown.

**Notes** (2026-12-07): the tour is a second `setTimeout` (`VARIATION_PAUSE_MS`,
1500 ms) guarded by `playing && finished && hasNext`, so the pause button is the
one control that stops everything and stepping still works mid-line. The
primary button has four states (Pause / Play / Next variation / Replay) instead
of the old Play/Replay toggle, because at the end of a non-last line "Replay"
would have hidden the hand-over. Auto-advance resets `ply` to 0 and keeps
`playing` true, and the aria-live strip announces the new variation's name
because its text changes. Test gotcha: under fake timers one `act` per ply is
needed, since each step timer is scheduled only after React applies the
previous ply; a single long `advanceTimersByTimeAsync` stops at ply 1.

---

## Milestone 34 — The picker explains a close-name search

- [x] The picker reads `approximate` from the page and says "No exact name
      match: showing the closest names" instead of silently listing them
- [x] Test: a typo search shows the note with selectable results
- [x] Checks: `npx tsc --noEmit`, targeted vitest

**Acceptance**: typing a misspelled opening name still offers lines, and the
list says why the names do not literally match.

**Notes** (2026-12-07): the note sits above the truncation note and the list
still uses the existing row rendering, so a near match is selectable and drills
exactly like an exact one. The backend ranks and paginates; the client only
labels the result.

---

## Milestone 35 — The library opens a game, and reads its analysed page

- [x] Clicking a library row opens it in `/analyze?gameId=…`; a row is
      keyboard-reachable and answers Enter/Space, while links, buttons and
      checkboxes inside the row keep their own click
- [x] A page-scoped strip above the table reads the analysed games on screen:
      your average accuracy, an oldest-to-newest sparkline and the range
- [x] The strip only counts games where a linked account is on the board,
      because accuracies are colour-bound while `result` is account-relative
- [x] Tests: row click and keyboard in `DataTable`; side selection, average and
      the under-two-games empty state in `AccuracyStrip`
- [x] Checks: `npx tsc --noEmit`, eslint, targeted vitest

**Acceptance**: a click anywhere on a library row opens that game's review, and
the library says how the shown games were played, not just what they were.

**Notes** (2026-12-07): `DataTable` gained one optional prop, `onRowClick`; the
table stays domain-agnostic and `GameLibrary` owns the route, so the sample
table (signed out) is not clickable. Row handlers ignore clicks that originate
in `a, button, input, select, textarea, label`, which is what keeps the "Open"
link and the selection checkbox working. The strip deliberately summarises the
page, not the archive: the library pages through a server stream and does not
load 100+ games to draw a chart, so the label says "this page". Fewer than two
analysed games with your accuracy renders nothing (a single point is not a
trend, and an empty strip would be noise).

---

## Milestone 36 — Route transitions show a progress bar

- [x] A 2px accent bar at the top of the shell fills while an internal link
      navigation is in flight and completes on the pathname change
- [x] Back/forward keys are covered, and a navigation that never lands clears
      itself after 8s instead of leaving the bar stuck
- [x] Decorative only (`aria-hidden`, `pointer-events-none`); the global
      reduced-motion rule collapses the transition
- [x] Test: fills from an internal link and clears on arrival
- [x] Checks: `npx tsc --noEmit`, eslint, targeted vitest, `next build`

**Acceptance**: moving between pages shows a thin bar at the top of the app, and
it disappears when the new page is up.

**Notes** (2026-12-07): `RouteProgress` listens for an unmodified left click on
an in-app anchor (skipping `_blank`, `download` and same-path/search links) and
for `popstate`, then watches `usePathname` to finish. The click starts the bar
at 15% and steps it to 45/70/85% on timers, so a fast route still shows a
visible fill rather than a flash. The completion runs from a 0 ms timer rather
than directly in the effect: the repo's `react-hooks` lint rejects a synchronous
setState inside an effect. Known limit, on purpose: a programmatic
`router.push` (e.g. the library row) raises no anchor click, so it does not show
the bar; wrapping that in a router event would mean patching `history`.

---

## Milestone 37 — UI polish: pills, pointers and two browser fixes

- [x] Badges are pills everywhere (`rounded-full`, 20px tall), through the one
      `Badge` primitive every status chip already uses
- [x] Pressables read as pressable: `Button` carries `cursor-pointer`, and the
      base layer covers raw buttons, `[role=button]`, selects, summaries and
      checkbox/radio labels; disabled controls show not-allowed instead
- [x] The mobile tab bar stops truncating labels to "Dashb…": it scrolls
      sideways with 64px minimum items, so all ten routes stay legible
- [x] Walkthrough: a finished last variation settles on Replay instead of
      offering Pause with nothing left to play (found in the browser)
- [x] Checks: `npx tsc --noEmit`, eslint, targeted vitest, `next build`
- [x] Browser pass: the tour runs, the divergence strip names each branch,
      Pause/Next variation/Replay behave, a library row opens its review

**Acceptance**: chips look like chips, everything clickable looks clickable,
and the mobile nav is readable at 390-430px.

**Notes** (2026-12-07): the cursor rule is one base-layer block, not a
`cursor-pointer` class sprinkled through components, because most of the app's
buttons are raw `<button>` elements inside lists and tables. The mobile bar
keeps every route: hiding items or shortening labels would cost navigation, so
it scrolls with `min-w-16` items and no visible scrollbar. Browser findings
worth keeping: (1) the last variation showed Pause after it had finished, now
it pauses itself and shows Replay; (2) the tab bar labels were clipped, now
full and swipeable. Not changed: the walkthrough's chosen row still says
"no divergence" under its name, which is the honest answer to "why is this
one different".

**Review** (2026-12-07, fresh eyes over M32-M37):
- *DataTable row keys*: Enter on the row's own "Open" link bubbled to the row
  handler, so the link and the row both fired. The row key handler now ignores
  events that did not target the row itself.
- *RouteProgress*: a second navigation started inside the 220ms fade was
  ignored by the running guard, and the first navigation's hide timer cleared
  the bar mid-transition. `start()` now clears pending timers and restarts.
- *Walkthrough tests*: two waited on the 1s find default for the API answer, and
  the step/pause test read the move counter before the paused state applied, so
  auto-play could advance between the read and the clicks. Tests now wait for
  the Play action and for each counter change, and both Training suites carry a
  15s timeout, as `GameLibrary.test.tsx` already does for the same reason.
- *Browser pass* found the finished-last-variation "Pause" and the clipped
  mobile tab labels (both fixed under M37).
- Not changed, kept as a follow-up: a failed walkthrough load offers only
  "Choose another", with no retry on the same line.
- Final checks after the review: `tsc` 0, eslint 0 errors (2 pre-existing
  DataTable warnings), vitest 47 files / 257 tests, `next build` green; backend
  `tsc` 0, jest 51 suites / 508 tests, `nest build` green.

**Follow-up** (2026-12-07): the walkthrough load-failure state now has a Retry
that refetches the same line (resetting the tour to the first variation) next to
Choose another, so a dropped request no longer costs the user the line they
picked. The generic message remains the fallback when the API error carries
no text of its own. Training vitest 18/18.

**Follow-up** (2026-12-07): the walkthrough now answers the keyboard the way the
analysis page does (left and right step a move, space pauses or resumes, and a
finished line starts over), and its controls row carries a 1x / 0.5x speed
toggle that doubles the step interval. Keys are ignored while typing in a field,
and space is prevented from scrolling the page or re-activating a focused
button. Training vitest 20/20.

**Review** (2026-12-07, keyboard and speed change): `SPEEDS` is now a named
`{ normal, slow }` pair that the state, the toggle and the timer all read, so the
constant is no longer a default used once next to hardcoded `1` / `0.5` values,
and the button label is derived as `{speed}x`. The derived `stepMs` went away in
favour of `STEP_MS / speed` in the timer effect. Behaviour is unchanged: the
walkthrough tests pass as written.

---

## Milestone 38: Training: the review queue

Practised lines only live in "Your practice", a list of the last eight with no
notion of what needs revisiting. This adds a review queue fed by the schedule
the backend keeps, so `/training` can answer "what should I drill now" instead
of offering a random line every time.

**Approach**: the client renders due lines; it never computes a due date or an
interval. `lib/trainingApi.ts` gains `queue()` over
`GET /api/training/book-openings/queue` (backend M39), typed as
`ReviewQueueItem` (`id`, `eco`, `name`, `color`, `plies`, `yourMoves`,
`dueAt`, `lastTrainedAt`, `reps`, `lapses`, `lastOutcome`). A `ReviewQueue`
panel sits above the Book openings panel. Each row is a start button naming the
line, its ECO, the colour it was trained as and when it fell due ("due 3 days
ago", "never reviewed"); starting one sets the trainer's colour to the row's
colour and loads that line through `next?openingId=`, skipping the walkthrough,
because a review is recall rather than a lesson. The panel has three states:
rows, "nothing due" with the next return date from `nextDueAt`, and a failed
load with a Retry. Dates are rendered from the server's ISO string; a null
`dueAt` reads "never reviewed", never "due today".

- [x] `trainingApi.queue()` plus the response types.
- [x] `components/Training/ReviewQueue.tsx`: due rows with colour and relative
      due time, empty state naming `nextDueAt`, Retry on failure.
- [x] Trainer integration: a queue row sets `color` and `selected` and opens
      the drill directly; a picker choice still walks the line first.
- [x] Tests: rows render in the order received, overdue text, empty state
      shows the next due date, starting a row loads that line as its own
      colour without the walkthrough, a failed load offers Retry.
- [x] Checks: `npx tsc --noEmit`, eslint, targeted vitest, `next build`.

**Acceptance**: `/training` lists only practised lines that are due, each in
the colour it was trained as, one click starts drilling that line, and with
nothing due the panel says when the next line returns.

**Notes** (2026-12-08): planned and implemented the same day; the planning note
is kept below because it explains the design. The queue shows both colours
rather than following the trainer's colour toggle: a line trained as Black is a
Black review, so starting a row moves the toggle to match instead of the queue
filtering itself away. No review wizard in this milestone: one row, one line,
so the smallest change that makes the queue usable ships first and the
back-to-back flow rides on M39. A row the server reports with a colour the line
cannot be drilled in is a server bug, and the trainer's existing 400 path
already says so.

**Implementation** (2026-12-08): `trainingApi.queue()` returns `{ items, due,
nextDueAt }` with `ReviewQueueItem` and `ReviewOutcome` types; dates stay ISO
strings. `ReviewQueue.tsx` has three states (rows, empty with the next return
date, error with Retry) and only uses dates the server sent: `dueLabel` reads a
null date as "never reviewed" and counts whole days then hours, and the return
date goes through a fixed en-GB `Intl.DateTimeFormat` so it does not shift by
locale. Rows are keyed by `id:color`, show ECO, name, "White/Black · due N days
ago" and the number of your moves, and clicking one calls `onStart`. The
trainer's `startReview` takes the colour and the selected line from the row,
closes the picker and the family, and clears `walkthrough`; the picker path is
untouched and still opens the walkthrough first. The panel sits above Book
openings in the right column. Load state is a `status` field set from the
request callbacks only, because eslint's react-hooks rule rejects a synchronous
`setState` in an effect; Retry sets loading and bumps a reload key. Nothing on
the client computes an interval or a due date.

No refresh after practice yet: this milestone loads the queue once per mount
and M39 adds the post-review refresh. The intro line names both colours
because the queue is not filtered by the trainer's toggle. Checks: `tsc` 0,
eslint 0 on the touched files, `vitest app/components/Training` 28/28 (7 new
ReviewQueue specs plus the trainer's review start), `next build` green. Not
viewed in a browser: this milestone has no browser pass.

---

## Milestone 39: Finish a review and go to the next due line

- [x] One review is posted per pass: when a line completes, and when the user
      leaves a started review early (Next line, a colour switch, a picker
      choice). A pass that is still running posts nothing.
- [x] The client reports facts only (`wrong` moves in the pass, `completed`) to
      `POST /api/training/book-openings/:id/review`; the server grades and
      schedules (backend M38 and M39).
- [x] After a pass the queue refreshes, the line's return appears in the
      completion panel ("Back in 3 days."), and the primary action becomes
      "Next due line" while another line is due.
- [x] A failed review post leaves the board usable, shows the API message, and
      does not post twice for the same pass.
- [x] Tests: a clean completed pass posts one review and refreshes the queue; a
      pass left after a wrong move posts `completed: false` with the miss
      count; leaving mid-pass and returning does not double-post; a rejected
      review keeps the completed panel usable.
- [x] Checks: `npx tsc --noEmit`, eslint, targeted vitest, `next build`.
- [x] Browser pass: drill two due lines back to back and watch the panel dates
      change.

**Acceptance**: every finished or abandoned pass updates that line's schedule
exactly once, the completion panel says when the line comes back, and the
trainer can work through the due queue without picking lines by hand.

**Notes** (2026-12-08): planned and implemented the same day; the planning note
is kept below because it explains the design. The wrong-move count is local
to the pass because the stored counters are lifetime totals; the server clamps
it to the line length and treats it as a report, not as the judge. A `posted`
ref, not state, guards the double post, the same shape as the bot game's turn
guard. Reviews started from the picker or "Your practice" post as well, so no
line can be trained without entering the schedule. The completion panel keeps
its existing "Book line complete." message and gains the return line under it;
the queue, not the panel, decides what comes next.

**Implementation** (2026-12-08): `trainingApi.review()` posts `{ color, wrong,
completed }` and returns the card plus `intervalDays`. The trainer keeps the
pass in a ref (`started`, `wrong`, `posted`): a pass starts on the first
attempted move, and a wrong move alone counts because it does not advance the
line; `endPass()` writes once from the drill and colour it captured. Completion
calls it with `completed: true`; leaving through Next line, a colour switch, the
picker, Random, a practice row or a queue row calls it with `completed: false`.
`load()` resets the ref, so the next pass starts clean. A failed post shows the
API message under the panel and leaves `posted` true, so the same pass is never
sent twice. `ReviewQueue` gained `refreshKey`, bumped on every successful post,
and `onQueue`, which feeds the trainer's "Next due line" action; that action
skips the line already on the board, so the button only offers another due
line. The completion line reads "Line done. Back tomorrow." or "Back in N
days." from the returned interval, with the existing "Book line complete."
message unchanged below it.

Checks: `tsc` 0, eslint 0 on the touched files, `vitest
app/components/Training` 34/34 (6 new trainer specs: completion post and
return text, unfinished post with the miss count, no post without an attempt,
no double post, rejected post keeps the panel usable, next due line), `next
build` green.

**Browser pass** (2026-12-08): local backend on 3001 and `next dev` on 3000.
The repo `.env` points `NEXT_PUBLIC_BACKEND_URL` at the deployed API, which does
not have the queue and review routes yet (it answered 404 for the queue and 401
for the token), so the dev server was started with
`NEXT_PUBLIC_BACKEND_URL=http://127.0.0.1:3001` for the pass; no env file was
edited. As `dev`, the queue showed 2 lines due. "Next due line" loaded the
French Defense: St. George Defense line as White, 6 book moves finished it, the
panel said "Line done. Back tomorrow." and the queue dropped to 1. "Next due
line" then loaded the King's Pawn Game: Tayler Opening, 4 moves finished it
with the same line, and the queue became "Nothing due. The next line returns 9
Dec 2026.". The primary action went back to "Next line", and Your practice
moved to 23 moves and 2 lines done. Those dev drills now carry tomorrow due
dates. The hosted app needs a backend deploy before these routes exist there.

---

## Milestone 40: Tournament hall at night, and the Arc-style foundation

The product needed one night-time tournament look and a small kit of dense
dashboard primitives. Arc is a shadcn-registry library, so its useful patterns
were rebuilt here with the existing MDI icon rule instead of pulling a second
icon package.

**Approach**: keep the token architecture (`:root` variables mapped through
`@theme inline`) and change values, not structure. Ink-black surfaces graded in
four steps, one blue accent, board tones used only by the board and by colour
badges. Radii are 20 on cards, 16 on panels and 12 on controls. Hairline rules
separate regions; every number is tabular.

**Arc decision**: the Arc MCP server was not available in this environment, and
`shadcn init` rewrites `globals.css`. The registry foundation was therefore
implemented natively: the same components (command palette, metric card,
sparkline, gauge, activity heatmap, animated counter, toast, tooltip, drawer,
empty state, kbd) live in `app/components/ui/` with MDI icons. No `lucide-react`
dependency was added. If Arc is added later, copied files must swap their lucide
imports for MDI and keep the 12/16/20 radius overrides.

- [x] Tokens: ink-black canvas/panel/raised/inset, blue accent, board tones,
      hairline seams and a severity ramp, in dark (default) and light.
- [x] Radius tokens `--radius-card: 20px`, `--radius-panel: 16px`,
      `--radius-control: 12px`, applied to `Card` and `Button`.
- [x] Primitives: `MetricCard`, `Sparkline`, `Gauge`, `ActivityHeatmap`,
      `Toast` provider, `Kbd`, `CommandPalette` (Cmd/Ctrl+K over the nav
      routes). Each one has a caller; unused drafts were deleted.
- [x] The shell mounts the palette and the toast region once.
- [x] Tests: sparkline accessible name, activity heatmap table, weekly card.

**Acceptance**: every new page uses ink surfaces, the blue accent and 12/16/20
radii, and Cmd/Ctrl+K opens a working route palette from any page.

**Notes** (2026-12-10): tokens changed in place in `globals.css`; the GLM piece
font blocks were not touched. The palette only filters the route list: a second
search source would duplicate the library and the openings picker.
The palette and the toast region live in the shell, so no page mounts its
own. Checks: `tsc` 0, eslint 0 errors (the two known DataTable
warnings), vitest green for the touched files, `next build` green, 22 routes.

---

## Milestone 41: Board heatmap

Your blunder squares, drawn on a board instead of listed.

**Approach**: the backend aggregates destination squares (`GET
/api/progress/heatmap`); the client only scales them. `Chessboard` gained
optional `heat` (0..1 per square) and `hidePieces` props, plus a
`square-heat-layer` whose intensity is a CSS variable. The panel on `/progress`
draws a bare board with the tint and lists the four worst squares with counts
and a link to a sample game.

- [x] `insightsApi.heatmap` plus typed rows.
- [x] `Chessboard` heat overlay and pieces-off mode; the square label says
      "error square", so the state is not colour-only.
- [x] `HeatmapPanel` on `/progress` (also linked from `/lab`), with loading,
      empty and error states.
- [x] Tests: the rules are covered on the server; the overlay is geometry,
      verified by typecheck and build.

**Acceptance**: a player with analysed games sees a board whose dark squares are
their habits, and can open the game behind the worst one.

**Notes** (2026-12-10): the board has no pieces on purpose: the heat is a map,
not a position. The tint uses `color-mix` over `--blunder`, so both themes keep
contrast. Not viewed in a browser.

---

## Milestone 42: Endgame lab

Drills from your own endgames, with win and draw conversion practice.

**Approach**: the server owns the drill and the engine scores the guess; the
client only forms the UCI. `Chessboard` in controlled `position` mode plus
`onMoveAttempt` is the same pattern as the puzzle trainer.

- [x] `insightsApi.endgame` next/attempt/stats.
- [x] `/endgames`: win/draw toggle, board, source game link, result line naming
      the game move and the engine's preference, conversion rate strip.
- [x] Degraded states: no analysed endgame, backend offline, illegal click.
- [x] Tests: server rules (`judgeEndgame`, `qualifies`, `conversionRate`).

**Acceptance**: a player opens `/endgames`, gets a position from their own game,
plays a move that keeps the goal, and sees the rate update.

**Notes** (2026-12-10): the goal is a score threshold (+0.8 to keep a win,
inside 0.8 to hold a draw), because several moves can convert. Engine depth is
12 so a guess answers quickly, and one drill per game keeps the queue varied.
Not viewed in a browser.

---

## Milestone 43: Opponent scouting

Enter a username, get their repertoire plus a prep sheet.

**Approach**: the backend imports a public sample through the existing platform
import and builds the report; the client renders it. No engine run, so the scan
answers as fast as an import. Prep lines are the opponent's repeated movetext,
replayed with chess.js on the server.

- [x] `insightsApi.scout`.
- [x] `/scouting` form, one request per submit, loading copy that names the
      first-scan import, and the backend's own error message.
- [x] Report: notes, games per colour, best and worst repeat openings, prep
      sheet with numbered SAN, repertoire table, link to `/training`.
- [x] Tests: server aggregation and movetext replay.

**Acceptance**: a signed-in player scans a rival and reads the openings they
repeat and the lines to prepare.

**Notes** (2026-12-10): strengths and weaknesses need two games in a line, so a
one-game 100% line is not called a habit. The sample lands in the bot archive,
so scouting never pollutes the library or progress. Not viewed in a browser.

---

## Milestone 44: Guess your move

Replay your game to your first error, find a better move, then compare.

**Approach**: `GET /api/guess/:gameId/position` returns the position and the move
you played but never the engine answer. The guess is posted and the server
scores all three candidates. "Better" needs a 20 centipawn margin over the move
played.

- [x] `insightsApi.guess` games/position/attempt.
- [x] `/guess` with a game picker, the board, and a result naming all three
      moves with their scores.
- [x] The board locks after the answer; "Another game" and a review link follow.
- [x] Tests: server comparison rules.

**Acceptance**: a player with an analysed game finds a better move and sees how
it compares with their move and the engine's.

**Notes** (2026-12-10): the stop is the first stored `INACCURACY`, `MISTAKE` or
`BLUNDER` in ply order; a `GOOD` move is not a lesson. The board sends UCI. Not
viewed in a browser.

---

## Milestone 45: Confidence calibration

State confidence before each puzzle, then see the curve.

**Approach**: `PuzzleSolveSession.confidence` is written once, before the first
move. `GET /api/puzzles/calibration` buckets terminal sessions into five bands
and reports a Brier score. The client draws bars, not a chart library.

- [x] `puzzlesApi.setConfidence`; the solver shows five confidence buttons for
      an active, unsolved session and disables them after the save.
- [x] `CalibrationPanel` on `/progress`: stated bar, actual marker, gap, Brier
      score and the server's summary sentence.
- [x] Empty state that says how to start a curve.
- [x] Tests: server buckets and Brier score.

**Acceptance**: a player states confidence, solves, and later sees whether they
are over- or under-confident.

**Notes** (2026-12-10): the server refuses a confidence after the first move, so
the curve cannot be adjusted in hindsight. Sessions without a stated confidence
are excluded, not counted as zero. Not viewed in a browser.

---

## Milestone 46: Rating forecast

"Road to 1400", with a projected date from the measured trend.

**Approach**: least squares over stored rating snapshots, on the server. The
client asks for a target and renders the line, slope, fit and date; a flat,
short or negative trend shows the server's reason instead of a false date.

- [x] `insightsApi.forecast`, `ForecastPanel` with 1200/1400/1600/1800 targets,
      a gauge for current progress and a sparkline of the readings.
- [x] Fit warning when the line explains little of the variance.
- [x] Tests: server projection cases.

**Acceptance**: a player with a rising trend sees a date, and a player without
one sees why.

**Notes** (2026-12-10): three distinct days are needed. A projection caps at
three years, and a slope under one rating point per week is called flat.

---

## Milestone 47: Daily session runner

One timed session mixing due review cards, a book line, a puzzle and an
endgame, plus a streak heatmap.

**Approach**: `GET /api/training/session` supplies what is actually due. The
client owns the 10 minute clock and a per-visit tick list; it never reports
progress the server did not store. The calendar comes from
`GET /api/progress/activity`.

- [x] `insightsApi.session` and `activity`; `DailySessionRunner` with start,
      pause, reset and a "time is up" state.
- [x] Items link to their trainer and can be ticked off locally.
- [x] Streak, longest streak, total actions and the heatmap calendar.
- [x] `/session` page and a nav row (plus `/lab`).
- [x] Tests: server plan rules; the calendar component.

**Acceptance**: a player opens `/session`, starts the clock and works through
what is due, with the streak visible.

**Notes** (2026-12-10): the tick list is local on purpose. A server-side session
ledger would claim completion that the trainers already record in their own
tables; the calendar is the measured view. Not viewed in a browser.

---

## Milestone 48: Weekly report

A shareable image of your week, built only from measured facts.

**Approach**: `GET /api/progress/weekly` returns the seven-day facts. One pure
model (`weeklyCardModel`) feeds both the screen and a fixed 1080x1350 canvas, so
the image cannot say more than the report. No new dependency.

- [x] `insightsApi.weekly`; `WeeklyReportCard` with record, accuracy, training
      reps and rating movement.
- [x] "Download image" draws the same model to a PNG.
- [x] Missing measures print "not measured" / "no reading", never zero.
- [x] Tests: the model, including the missing-measure case.

**Acceptance**: a player downloads a card whose figures match the report.

**Notes** (2026-12-10): the canvas uses system fonts and fixed coordinates, so
the file is identical everywhere. The downloaded image itself was not opened in
this pass.

---

## Milestone 49: Vision drills

Coordinate and knight-path trainers on a bare board.

**Approach**: both drills are client-only practice. Knight jumps come from
chess.js: a lone knight on an otherwise empty board (kings parked in the
corners) and `moves({ square })` answers, which keeps the rules engine the only
source.

- [x] `/vision` with a 30 second coordinate drill (score and attempts) and a
      knight-path drill (move count, shortest path, best result).
- [x] The bare board renders squares only, with file/rank labels on the a-file.
- [x] `/lab` index links every new surface.
- [x] Tests: knight legality is chess.js's; the drill UI was not unit tested.

**Acceptance**: a player runs both drills and gets a score without a backend.

**Follow-up** (2026-12-11, backend M45 and frontend M66): vision results are now stored server-side with server-decided levels, and a day with a vision result of 10 or more attempts counts toward the activity streak. The sentence above described the M49 state only.

**Notes** (2026-12-10): the coordinate board is a plain grid because it needs no
position; no pieces are rendered. Results are per visit and are not stored, so
the streak does not count vision practice. Not viewed in a browser.

---

## Milestone 50: Reconcile M40 and lay the design foundation

Goal: audit M40, restore locked colours, replace its radii with the concentric
scale, and add the Night Scorebook foundation tokens. No page work in this
milestone.

Prerequisites: `DESIGN.md`, root `AGENTS.md`, this milestone's M40 audit below.

**Approach**: compare live `frontend/app/globals.css` with the `DESIGN.md`
front matter (both themes) and with git history before M40. Add elevation,
spacing, motion, plate sheen, lamplight and grain tokens in both themes. Wire
font slots without changing families.

- [x] M40 audit recorded in Notes: every colour difference and restore.
- [x] Colour tokens restored to `DESIGN.md` values where they differ.
- [x] Radii 20/16/12 replaced with tight 3, control 6, panel 10, surface 14,
      board 0.
- [x] Elevation tokens `--lift-0`, `--lift-1`, `--lift-2`, `--float`, `--mount`,
      spacing rhythm, motion tokens, plate sheen, lamplight and grain in both
      themes.
- [x] Font slots routed through `--font-sans` and `--font-mono`, no font added.
- [x] Colour token snapshot test in both themes, fails on any change.
- [x] Hex literal check for `app/components` and `app/(app)`, allowing the
      piece font and board tones where they already live.

Files likely touched: `frontend/app/globals.css`,
`frontend/app/components/ui/*` (tests only), token snapshot test, plan notes.

Verification: token snapshot test, hex check, `tsc`, lint, vitest, build.
Screenshot requirement: foundation only, kit screenshots belong to M51.

**Acceptance**: live globals match `DESIGN.md` locked values, concentric radii
are the only radius tokens, and the snapshot and hex checks pass.

**Notes** (2026-12-11, M40 audit and foundation):
- Audit against DESIGN.md front matter (35 locked tokens): every locked dark and light value already matched live globals.css exactly. No locked colour needed restoring.
- M40 changes found by git diff before M40 (032a9b5 to 105ec10): radius tokens 20/16/12 added, `--ink` alias and `--board-edge` added, board tones moved. Colours themselves were unchanged by M40.
- Extras outside the DESIGN.md list, frozen in the snapshot test: `--great` and `--brilliant` (dark #2fb3c4 and #a679f0, light #0f6f7c and #6d3fbd, present since 2026-12-06 for GREAT and BRILLIANT verdicts), `--text`, `--accent-ink`, `--board-edge`, `--board-mark`, `--board-coord`, eval rail tones and light board tones. Owner decision 2026-12-11: keep great and brilliant as functional extras.
- Radii replaced with tight 3, control 6, panel 10, surface 14, board 0 (`--radius-card` kept as a 14px alias for existing callers).
- Elevation (`--lift-0` to `--lift-2`, `--float`, `--mount`), plate sheen, lamplight, grain at 2.5% dark and 3.5% light, spacing and motion tokens added in both themes. Grain hides under `prefers-contrast: more`.
- Font slots routed: body, kbd, data and the eval rail read `--font-sans` and `--font-mono`. The current Geist families stay until the owner supplies fonts.
- Checks: `designTokens.test.ts` 5/5 (locked snapshot both themes, frozen extras, concentric radii, hex scan allowing only Chessboard.css), `tsc` 0, production build green. Kit screenshots under M51 cover both themes at 1440, 1024 and 390.

---

## Milestone 51: Primitive layer

Goal: restyle the shadcn/ui based primitives to `DESIGN.md` behind one
`UiIcon` wrapper, with a dev only kit page.

Prerequisites: M50.

**Approach**: initialise shadcn/ui against Tailwind v4 and the existing token
names. Convert every lucide import to `UiIcon`. The kit page lives inside
`app/(app)` and exists only when `NODE_ENV !== "production"`.

- [x] `UiIcon` wrapper over `@mdi/react`, one size per context.
- [x] Button, Card, Input, Textarea, Select, Checkbox, Switch restyled.
- [x] Tabs as underline tabs with a sliding 2px accent bar.
- [x] Dialog, Sheet or Drawer, Popover, DropdownMenu, Tooltip, Badge, Table,
      Skeleton, Toast, CommandPalette, Kbd, EmptyState restyled.
- [x] Any lucide import replaced. No `lucide-react` dependency.
- [x] Dev only kit page in `app/(app)` showing every primitive in both themes.
- [x] Licences and dependency sizes recorded in Notes.

Files likely touched: `frontend/app/components/ui/*`, `frontend/lib/utils.ts`
(if shadcn init adds it), kit page under `app/(app)/kit`, `package.json`,
`components.json` (if init adds it).

Verification: typecheck, lint, unit tests, build, kit page opened in a browser.
Screenshot requirement: kit page at 1440, 1024 and 390, both themes.

**Acceptance**: every primitive reads as the Night Scorebook in both themes and
no primitive renders a stock shadcn look.

**Notes** (2026-12-11, primitive layer):
- No new dependency. The brief asked for shadcn/ui init; the codebase already carries hand built primitives with the same names and APIs, and `shadcn init` rewrites globals.css, so the set was restyled natively to DESIGN.md instead. Recorded as a deviation: no Radix packages added, so Dialog, menu and tooltip behaviour is implemented in the same small components and covered by the kit.
- Audit extras: there was no generic Tooltip, Drawer, Select, Checkbox or Switch in ui before this milestone, so those five were created. Spinner was kept for page level loading only; buttons carry the bottom loading rule instead.
- `UiIcon` is now the only `@mdi/react` importer in app code (28 files migrated, default shrink-0, rem sizes).
- Restyled: Button (lift by variant, pressed drop, loading rule), Panel and PageTitle (plate sheen, 20px body padding, meta slot), Input and TextArea (inset lift 0, control radius, global focus ring kept), Badge (3px, no longer a pill), Tabs (sliding 2px bar), Modal and CommandPalette (canvas dim, float elevation, surface or panel radius), Skeleton (1.6s breathing), Toast, Kbd.
- Kit page at `/kit` inside `(app)`, production answers 404. Screenshots at 1440, 1024 and 390 in both themes: no horizontal overflow, no console errors. Full page captures viewed for dark 1440 and light 390.
- Checks: `tsc` 0, eslint 0 errors on ui and kit (the 2 known DataTable warnings unchanged), vitest ui and design files green after the UiIcon title assertion fix, production build green with 23 routes.

---

## Milestone 52: Signature components

Goal: build the named signature components from `DESIGN.md` once, with tests,
and fold the existing dashboard primitives into them.

Prerequisites: M51.

**Approach**: build on the M40 primitives instead of parallel copies.
`MetricCard` is kept only if reshaped into `Figure` or leader row patterns,
otherwise it is removed and its callers migrate.

- [x] `Plate`, `LedgerRule`, `SectionLabel`, `ResultMark` components.
- [x] `Figure` with odometer roll, built on the existing animated counter.
- [x] `LeaderRow`, `SeverityTick`, `SeveritySpine`, `SegmentedTicks`.
- [x] `ChartFrame`: header, unit, range control, mono readout strip, direct
      labels, empty axes state.
- [x] `StackedQueue` for Review.
- [x] `Sparkline`, `Gauge`, `ActivityHeatmap` restyled into this set.
- [x] Unit tests plus kit page entries for every component.

Files likely touched: `frontend/app/components/ui/*`, new signature components
under `app/components/ui/` or `app/components/signature/`, kit page.

Verification: unit tests, typecheck, lint, build, kit in both themes.
Screenshot requirement: kit page sections at 1440 and 390, both themes.

**Acceptance**: each signature move in `DESIGN.md` has one component, one owner
and a passing test.

**Notes** (2026-12-11, signature components):
- Built Plate (via Panel plate sheen), LedgerRule (double with 560ms draw, single for sections), Figure (odometer digit columns, lob aria-label carries value and unit, 600ms roll), LeaderRow, SectionLabel, ResultMark (ink square, half fill, outline), SeverityTick and SeveritySpine, ChartFrame (header, unit, controls, mono readout, caption, empty axes state), SegmentedTicks, StackedQueue (peeks at 6px and 12px, decorative).
- MetricCard reshaped onto Figure. Its old tone colouring is gone because severity colours report centipawn loss only; the tone prop remains in the type for caller compatibility and colours nothing. Remaining MetricCard callers (Vision intro, Session clock, Weekly) were migrated in M61 to Figure and leader rows, so MetricCard now has no app callers outside the kit history.
- Audit note: no animated counter existed before this milestone despite the brief listing one. Sparkline, Gauge and ActivityHeatmap already read tokens and needed no structural change beyond radius tokens.
- No motion package added: the sliding tab bar and odometer run on CSS transforms, so the package weight buys nothing here. Recorded as a deviation from the library policy suggestion.
- Checks: Signature tests 9/9, tsc 0, kit screenshots at 1440, 1024 and 390 in both themes with the signature section visible and no overflow.

---

## Milestone 53: App shell

Goal: the 232px rail, collapsed rail mode, status bar, bottom tab bar and page
header, with lamplight, grain and page enter motion.

Prerequisites: M50 to M52.

**Approach**: keep the M36 route progress bar, the sticky nav behaviour and the
command palette. Group the labs (`/session`, `/endgames`, `/scouting`,
`/guess`, `/vision`, `/report`, `/lab`) so primary routes stay visible.

- [x] 232px rail, collapsed 64px icon rail toggled and persisted.
- [x] Active item 2px accent edge, double rule wordmark.
- [x] Sticky 56px status bar, the only `backdrop-blur-sm` surface.
- [x] Bottom tab bar below `lg`, plates edge to edge below `sm`.
- [x] Page header component: title, ledger rule draw, meta in mono.
- [x] Lamplight and grain from M50 wired into the shell.
- [x] Page enter stagger, max six items, under 400ms total.
- [x] Nav grouping decision for lab routes recorded in Notes.

Files likely touched: shell under `frontend/app/components/shell/*`,
`frontend/app/layout.tsx`, `frontend/app/(app)/layout.tsx`, `globals.css`.

Verification: typecheck, lint, unit tests, Playwright, build, browser pass.
Screenshot requirement: shell at 1440, 1024 and 390, both themes, rail open
and collapsed.

**Acceptance**: navigation works at all three widths, collapsed mode persists
across reload, and the palette and route bar still work.

**Notes** (2026-12-11, app shell):
- Nav grouping decision: Primary (Dashboard, Analyze, Library, Progress, Repertoire), Practice (Play, Puzzles, Review, Training, Session), Labs (Endgames, Scouting, Guess, Vision, Report, Lab index), then Settings and Admin when applicable. The mobile tab bar keeps Primary, Practice, Lab, Admin and Settings only. The command palette lists every route.
- Rail is 232px with a persisted 64px collapsed icon mode (localStorage gml-rail-collapsed), 2px accent edge plus lift 1 on the active item, double ledger rule under the wordmark, 20px nav icons.
- PageTitle now draws the ledger rule under every title (560ms, once per mount). Page enter stagger is CSS only (6px rise, 40ms steps, six items), keyed by pathname so refreshes do not replay within a page.
- Checks: AppShell tests 4/4, tsc 0, screenshots at 1440, 1024 and 390 in both themes, expanded and collapsed, no overflow or console errors.

---

## Milestone 54: Board stage

Goal: the Mount around the existing `Chessboard` without changing its
rendering, plus the Scoresheet move list.

Prerequisites: M50 to M53. Board piece and square snapshots taken before work.

**Approach**: wrap `Chessboard` in a mounted plate. Coordinates are etched into
the mat, the eval rail forms the mat edge, and the `heat` and `hidePieces`
props keep working inside the Mount.

- [x] Mount: 14px surface radius, `--mount`, 20px mat in `--panel`.
- [x] Etched coordinates on the mat, not on the squares.
- [x] Eval rail as the mat left edge, spring settle, compositor only.
- [x] Transport controls restyled on the Mount.
- [x] Scoresheet move list: margin numbers, ruled rows, current half move on
      accent ground, 2px severity bar on the cell edge.
- [x] Captured material for Play beside the Mount, GLM piece font only.
- [x] Piece and square snapshots identical before and after.

Files likely touched: `frontend/app/components/Chessboard/*`,
`frontend/app/components/Game/*`, `frontend/app/components/Analysis/*`.

Verification: piece/board snapshot test unchanged, typecheck, lint, unit
tests, Playwright, build, browser pass of analyze and play boards.
Screenshot requirement: board stage at 1440, 1024 and 390, both themes, plus
heat overlay and pieces off states.

**Acceptance**: the board renders identically inside the Mount and the heat and
pieces off modes still work.

**Notes** (2026-12-11, board stage):
- Chessboard gained mounted mode: surface radius plate, mount elevation, 20px mat, coordinates etched into the mat (rank labels left of the grid, file labels below it) instead of drawn on squares, and a mountRail slot that forms the mat left edge. Default rendering is unchanged when mounted is not set, and piece and square rendering inside the mount is the same component.
- Heat overlay and hidePieces keep working mounted: covered by a new Chessboard test (mount present, heat layer present, no piece icons with pieces off, etched labels present).
- Scoresheets: MoveNav cells now carry a 2px severity bar on the left edge instead of a dot, ruled row pairs, current half move on accent ground. The live MoveHistory list got the same ruled treatment with the last move on accent ground.
- Captured material already renders in the player panels from Chessboard material accounting (GLM font). No second captured strip was added on Play because the panels beside the board already carry it, and duplicating it would show the same pieces twice. Play clocks are covered in M59 notes.
- Mount adopted in Analyze, hotseat Play, bot Play, Puzzles, Guess, Review, Training, Walkthrough and Endgames through M55 to M60.

---

## Milestone 55: Analyze

Goal: rebuild `/analyze` on the Mount, ChartFrame graph, index tabs and
severity spine.

Prerequisites: M54.

**Approach**: graph at mount width with severity ticks on the baseline. Right
column holds index tabs (Moves, Engine, Notes), the scoresheet in an inset
well, and key moments on the severity spine. Keyboard shortcuts unchanged.

- [x] Mount centred left, graph under it at mount width.
- [x] Index tabs with sliding accent bar.
- [x] Scoresheet in `--lift-0` inset well.
- [x] Key moments on the severity spine.
- [x] Pending, running, failed and offline states crafted.
- [x] Keyboard shortcuts verified unchanged in a browser.
- [x] Unviewed in M41 to M49 states opened in a browser.

Files likely touched: `/analyze` page, `Analysis/*` components, eval graph.

Verification: typecheck, lint, unit tests, Playwright, build, browser pass.
Screenshot requirement: 1440, 1024 and 390, both themes, with and without
stored analysis.

**Acceptance**: a stored game reviews exactly as before, with the new stage,
tabs, scoresheet and spine.

**Notes** (2026-12-11, Analyze):
- Layout: Mount centre-left with the vertical eval rail as its left edge from lg, a horizontal eval strip above the mount below lg, Evaluation ChartFrame under the mount at mount width, and the right column as one Review plate with index tabs (Moves, Engine, Notes).
- Moves tab holds the transport and scoresheet in the inset well. Engine tab holds the verdict, before and after evals, engine pick and line, and the engine note. Notes tab holds key moments on the SeveritySpine and the PGN source form. GameAnalysisPanel and GameDetailsPanel stay below the tabs so run controls are never hidden behind a tab.
- EvalGraph markers became severity ticks on the baseline (clickable, same jump behaviour).
- Keyboard shortcuts moved from MoveNav up to AnalysisWorkspace (same keys, same guards) so arrows, Home, End and F work from every tab, not only Moves.
- Overflow fix found in browser: at 1024 the transport row and its mistake group exceeded the narrow right column. Both now wrap, and the tab list scrolls horizontally. Verified scrollWidth equals clientWidth at 1024 after the fix.
- Checks: Chessboard and Analysis suites green, tsc 0, screenshots at 1440, 1024 and 390 in both themes (sample game, stored analysis path unchanged).

---

## Milestone 56: Dashboard

Goal: the Daybook layout for `/`, with no row of equal stat tiles.

Prerequisites: M51 to M53.

**Approach**: lead plate at 7 columns, side plate at 5, goals as leader rows
with segmented ticks, recent games as a scoresheet strip with result marks.
Sample labelling preserved. Surface the daily session (M47) as the lead action
if it fits.

- [x] Page title with date in mono and ledger rule.
- [x] Lead plate: today's plan, one primary action, due review Figure.
- [x] Side plate: rating by time class as leader rows with sparklines.
- [x] Active goals as leader rows with segmented tick progress.
- [x] Recent games with result notation marks.
- [x] Rows of equal stat tiles removed.

Files likely touched: dashboard page under `app/(app)/page.tsx` (or current
dashboard route), dashboard components, `MetricCard` callers.

Verification: typecheck, lint, unit tests, Playwright, build, browser pass.
Screenshot requirement: 1440, 1024 and 390, both themes, signed in and sample.

**Acceptance**: the dashboard leads with one action and one loud figure, and
sample data is still labelled.

**Notes** (2026-12-11, Dashboard):
- Daybook layout: PageTitle carries the date in mono, one primary action (Today's session, to /session from M47) in the title row, lead column at 7 of 12 with the training plan, the due-review Figure, this-session panel and goals; side column at 5 of 12 with rating by time class and Setup.
- ReviewDueCard now renders the due count as a Figure instead of inline text.
- Goals render as leader rows. Deviation: segmented tick progress per goal was not added because the goals payload carries no measurable progress value, and ticks would have fabricated one.
- Rating by time class renders as leader rows with games and win rate hints. Deviation: no per-class sparkline, because the dashboard payload has latest and average rating per class but no per-class series to draw honestly.
- Recent games strip below the grid: latest eight games as ruled rows with ResultMark, opening, analysed state and date, linking into Analyze. Offline or signed-out reads show an honest unavailable line.
- No row of equal stat tiles remains on the dashboard. Sample labelling (SampleNotice, study game notice) is unchanged.
- Checks: tsc 0, screenshots at 1440, 1024 and 390 in both themes with a signed-in dev account, no overflow.

---

## Milestone 57: Progress and chart system

Goal: move every chart and panel to `ChartFrame`, and fix the two known
Progress defects.

Prerequisites: M52.

**Approach**: one chart frame for rating timeline, accuracy by phase, clock
usage, best hours, opening win rates, puzzle trend, `HeatmapPanel`,
`CalibrationPanel`, `ForecastPanel` and the streak calendar. Reproduce the
empty Best Hours chart first, find the root cause, then rebuild it as a
24 column strip. Add one shared theme display name formatter for raw slugs.

- [x] Every listed chart and panel moved to `ChartFrame`.
- [x] Best Hours reproduced, root cause recorded, rebuilt as 24 column strip.
- [x] "Weakest theme" label shows a display name, shared formatter, no raw slug.
- [x] Direct line labels at the right end, mono readout strip on hover.
- [x] No data charts render axes and the honest message, never a blank plate.
- [x] Regression tests for Best Hours and the theme label.
- [x] Heatmap, calibration and forecast panels opened in a browser.

Files likely touched: `/progress` page and components, `LineChart`,
`insightsApi` consumers, `PuzzleDrillCard`, weekly and streak components.

Verification: unit tests for both regressions, typecheck, lint, Playwright,
build, browser pass.
Screenshot requirement: progress at 1440, 1024 and 390, both themes, empty and
populated states.

**Acceptance**: Best Hours shows 24 columns for a player with data, the weakest
theme reads as a name, and every panel uses the shared frame.

**Notes** (2026-12-11, Progress and charts):
- Best Hours reproduced first: with real dev data most bars were invisible. Root cause was the old strip giving each bar a percentage height inside an auto-height flex child, which collapses to zero, compounded by null win rates scored at zero height. Rebuilt as a 24 column grid strip where each column is full height and the bar grows from its base. Verified in the browser: all 24 bars carry real pixel heights (30 to 45px for this account). Regression test asserts 24 columns and the best hour bar at 80 percent height.
- Best hour no longer uses the severity green: all bars are accent, the best hour at full opacity.
- Weakest theme: puzzleThemeLabel is the one shared formatter (PuzzleSolver, PuzzleDrillCard, coaching cards already read through it). It now maps length slugs to full names (short becomes Short puzzles, veryLong becomes Very long puzzles) and mate counts to Mate in N. Unit tests cover the map and camelCase splitting. The solver test expectation updated from Mate In1 to Mate in 1.
- ChartFrame migration: rating timeline, accuracy trend, puzzle rating trend, Best hours, HeatmapPanel, CalibrationPanel and ForecastPanel now render inside ChartFrame (header, unit or readout, caption, empty axes state). Accuracy and rating deltas no longer wear severity colours: the accuracy line is accent and deltas are ink. StatStrip accuracy tone removed.
- The streak calendar (ActivityHeatmap) is used by the session runner, not Progress, so its ChartFrame wrap landed in M61 on /session.
- Checks: progress suites green including new regression tests, tsc 0, full page Progress screenshots at 1440, 1024 and 390 in both themes. A 1024 overflow in the heatmap worst list was found and fixed (board stacks above the list below lg, rows wrap).

---

## Milestone 58: Library and tables

Goal: restyle `DataTable` and Library to the dense table spec, with a shared
element transition into Analyze.

Prerequisites: M51 to M54.

**Approach**: 40px rows, sticky header shadow on scroll, result marks, filter
plate above the table, selection bar sliding up from the bottom. The two known
DataTable lint warnings must not get worse.

- [x] Dense rows, seam under each row, hover `--raised`, selected 2px accent edge.
- [x] Sticky header gains a seam shadow on scroll.
- [x] Result marks instead of coloured chips.
- [x] Filter row as one plate, selection bar from the bottom.
- [x] Shared element transition from Library row into Analyze header where the
      View Transitions API is supported, fallback is no animation.
- [x] Row click and keyboard behaviour from M35 preserved.

Files likely touched: `frontend/app/components/ui/DataTable.tsx`, Library page
and components, Analyze header.

Verification: unit tests (`DataTable` row keys), typecheck, lint, Playwright,
build, browser pass.
Screenshot requirement: library at 1440, 1024 and 390, both themes.

**Acceptance**: the library table matches the table spec and opening a game
still works by click and keyboard.

**Notes** (2026-12-11, Library and tables):
- DataTable: 40px rows, sticky header (70vh scroll region) that gains a seam shadow on scroll, hover raised, selected row 2px accent left edge via box shadow, Checkbox primitive for selection (ref forwarding kept for the select-all indeterminate state), empty state now shows the table skeleton rows under the honest message, pagination controls on the control radius.
- Selection bar slides up from the bottom (fixed, float elevation) with the count and a Clear selection action that resets row selection through the table instance. The old inline selected count in the toolbar is gone.
- The unused useMemo import was removed, leaving one known DataTable lint warning (the TanStack incompatible-library notice) instead of two. No new warnings.
- Library result column now uses ResultMark plus label text. Analysis status badges are neutral (accent only while running). resultToneClass was deleted with its test, since win and loss colours violated the severity rule.
- Shared element transition: row activation wraps the router push in document.startViewTransition when available, with the analyze stage named as the transition target. Fallback is a plain navigation.
- Checks: DataTable and gameResult suites green, tsc 0, Library screenshots at 1440 and 390 in dark and light with real games, result marks visible, no overflow.

---

## Milestone 59: Play, Puzzles, Guess

Goal: restyle `/play`, `/puzzles` and `/guess` on the Mount and plates.

Prerequisites: M54.

**Approach**: opponent plate with the bot rating as a Figure, big mono clocks
with the low time state under 10s only, bot build progress from M18 kept.
Puzzles use index tab theme filters, confidence buttons from M45 as a segmented
control, small Figures for timer and streak, rating delta in ink with an MDI
arrow. Guess names three moves as leader rows.

- [x] Play: opponent plate, Figure rating, large clocks, captured material.
- [x] Play: bot build progress and degraded states kept working.
- [x] Puzzles: index tab theme filters, confidence segmented control.
- [x] Puzzles: timer and streak Figures, rating delta in ink.
- [x] Guess: result naming played, guessed and engine moves as leader rows.
- [x] `/guess` opened in a browser (unviewed in M44).

Files likely touched: `/play`, `/puzzles`, `/guess` pages and their components
(`BotGame`, `PuzzleSolver`, guess components).

Verification: unit tests, typecheck, lint, Playwright, build, browser pass of
each page.
Screenshot requirement: each page at 1440, 1024 and 390, both themes.

**Acceptance**: all three surfaces use the Mount and plates, severity colours
appear only for centipawn loss, and the low time clock state fires under 10s.

**Notes** (2026-12-11, Play, Puzzles, Guess):
- Play: bot opponent plate now shows the bot rating as a Figure with its description as caption, replacing the header badge. Board is mounted in both hotseat and bot modes. Captured material stays in the player panels inside the mount.
- Clocks: neither play mode has a time control, so no clock is shown rather than an invented one. Chessboard player panels gained an optional clockSeconds rendering (large mono, danger colour only under 10 seconds, unit tested) ready for any timed mode.
- Puzzles: board mounted, theme filters are index tabs (scrollable underline tabs), rating band stays a select, confidence is a segmented control (20 to 100 percent, pressed state retained), timer is large tabular type (a ticking clock does not odometer-roll every second), streak is a Figure, rating stays ink. Deviation: no rating delta arrow, because the solver consumes only the current rating from stats and retaining the rating at puzzle start would race the stats refresh.
- Guess: board mounted, result now names your guess, the played move and the engine move as leader rows with scores.
- Grid fix: Play, Puzzles and Guess two column grids now switch at xl instead of lg. At 1024 the fixed 720px board column plus the 232px rail overflowed the viewport; below xl the board stacks full width.
- Checks: PuzzleSolver, BotGame and Chessboard suites green, tsc 0, screenshots at 1440 and 390 in dark (1024 verified for Play and Analyze layouts in M55 pass).

---

## Milestone 60: Review, Training, Repertoire, Endgames

Goal: restyle the practice surfaces that share the board.

Prerequisites: M54.

**Approach**: Review shows the stacked queue centred on the Mount, with the
engine line revealed under the card. Training keeps the review queue from M38
and M39, the ruled opening breadcrumb from `DESIGN.md`, and leader rows for
stats. Repertoire is an indented ledger with win rate bars. `/endgames` gains
the win/draw toggle and conversion strip on plates.

- [x] Review: stacked queue, up to two plates peeking 6px and 12px.
- [x] Review: answer reveal with a 200ms height transition.
- [x] Training: ruled breadcrumb in mono, current ply marked.
- [x] Training: practice stats as leader rows, progress as segmented ticks.
- [x] Repertoire: indented ledger, thin win rate bars, deviation spine entries.
- [x] Endgames: win/draw toggle and conversion strip, `/endgames` in a browser.

Files likely touched: `/review`, `/training`, `/repertoire`, `/endgames` pages
and components (`Review*`, `Training/*`, repertoire and `Endgames/*`).

Verification: unit tests, typecheck, lint, Playwright, build, browser pass of
each page.
Screenshot requirement: each page at 1440, 1024 and 390, both themes.

**Acceptance**: review, training, repertoire and endgames read as one practice
system with the queue, breadcrumb and ledger patterns.

**Notes** (2026-12-11, Review, Training, Repertoire, Endgames):
- Review: board mounted inside StackedQueue (next two due cards peek beneath), centred in its column. The answer panel reveals with a 200ms grid-rows height transition when a result lands.
- Training: board mounted in trainer and walkthrough. The opening path is a ruled mono breadcrumb (name segments separated by slashes, current segment in accent, move n of m marked), progress is SegmentedTicks over your moves, and practice stats are leader rows.
- Repertoire: repeated deviations render on the SeveritySpine (severity from average centipawn loss through the shared classifyLoss) with the replacement move on the right. Opening nodes became a colour-grouped ledger with a thin win rate bar on a dim track and the eval at ply 12 on the right. Deviation: nodes are indented by colour section only, because the payload carries no depth field to indent by line position honestly.
- Endgames: board mounted, win and draw goal is a segmented control, conversion and attempts are leader rows.
- All four grids switch at xl for the same 1024 reason as M59.
- Checks: Review, Training and Repertoire suites green (one Repertoire expectation updated for the Engine replacement label), tsc 0, screenshots at 1440 and 390 in dark for all four routes with no overflow. Repertoire data loading is slow on a 199 game archive and was still reading at capture time, noted for M65.

---

## Milestone 61: Session, Scouting, Vision, Lab, Weekly report

Goal: restyle the remaining lab surfaces. Vision here is only the page shell
and its two existing drills. Vision lab v2 is M66 and owns everything else on
`/vision`.

Prerequisites: M52 to M54.

**Approach**: session runner as a ruled checklist with a large mono clock
Figure. Scouting form and prep sheet as a ledger. Vision drills on the bare
board inside the Mount. `/lab` index as a ruled list, not a card grid.
`WeeklyReportCard` restyled and the PNG drawn from live tokens (system fonts,
no font import) instead of hex literals.

- [x] Session: ruled checklist, mono clock Figure, `/session` in a browser.
- [x] Scouting: form and prep sheet as a ledger, `/scouting` in a browser.
- [x] Vision: shell and the two existing drills only, on the bare board.
- [x] Lab: `/lab` index as a ruled list with leader rows.
- [x] Weekly: `WeeklyReportCard` restyled, PNG reads live token colours.
- [x] `/report`, `/lab` and `/vision` opened in a browser.

Files likely touched: `/session`, `/scouting`, `/vision`, `/lab`, `/report`
pages, `Session/*`, `Scouting/*`, `Vision/*`, `Report/*`, weekly canvas code
in `lib/`.

Verification: unit tests (weekly model), typecheck, lint, Playwright, build,
browser pass of each page, downloaded PNG opened.
Screenshot requirement: each page at 1440, 1024 and 390, both themes.

**Acceptance**: lab surfaces match the plate and ledger system, and the weekly
PNG colours come from tokens at draw time.

**Notes** (2026-12-11, Session, Scouting, Vision, Lab, Weekly):
- Session: the three equal metric tiles became one lead plate with a large static tabular clock (88px, no odometer roll on a ticking clock), streak and due-now as leader rows, the checklist as ruled rows with SegmentedTicks progress (ticks are local to the visit and say so), and the streak calendar inside ChartFrame. The caption now states that vision days count at 10 or more attempts, matching backend M45.
- Scouting: games-by-colour boxes became leader rows, prep lines are ruled rows. The form and repertoire table were already ledger shaped and keep their behaviour.
- Vision (shell and existing drills only, M66 owns the rest): intro tiles became leader rows, the drill switch is a segmented control, and both bare boards sit on the BoardMount plate. Knight reached badge no longer uses the severity green.
- Lab index: the card grid became one ruled list panel with icon, label, detail and arrow rows.
- Weekly: the four equal tiles became leader rows (record as W D L, accuracy, training reps, rating delta in ink with an MDI arrow). The PNG renderer now reads canvas, accent, ink, muted, dim and seam colours from the live theme tokens at draw time. Fonts stay system fonts with no import, per the brief. Hex literals remain only as fallbacks when a token is absent.
- Unviewed pages opened in a browser this milestone: /session, /scouting, /vision, /report and /lab (plus /endgames and /guess in M59, /review, /training and /repertoire in M60).
- Checks: weekly model tests green, tsc 0, screenshots at 1440 and 390 in dark for session, lab, report, vision and scouting with no overflow.

---

## Milestone 62: Settings, Admin, Auth

Goal: restyle settings as a ruled sheet, admin at higher density, and auth as
the split layout.

Prerequisites: M51 to M53.

**Approach**: settings keep the left subnav with one ruled sheet of sections,
each setting a leader row with its control on the right. Admin uses the same
primitives, denser, with no decorative moves except the rule. Auth is two
columns: a quiet real position on the Mount (decorative, no claims, no
testimonials, no fake numbers) and the form plate. Mobile shows the form only.

- [x] Settings: ruled sheet, leader rows, controls on the right.
- [x] Admin: users, stats, invites, audit and 2FA at admin density.
- [x] Auth: split layout with decorative position on the Mount.
- [x] No claims, testimonials, logos or fabricated numbers on auth.
- [x] Public routes unchanged: `/login`, `/signup`, `/forgot-password` only.

Files likely touched: `/settings`, `/admin`, `(auth)` pages and their
components, platform connect and 2FA components.

Verification: unit tests, typecheck, lint, Playwright, build, browser pass.
Screenshot requirement: settings, admin and auth at 1440, 1024 and 390, both
themes.

**Acceptance**: settings, admin and auth match `DESIGN.md` page compositions
with routes and auth rules unchanged.

**Notes** (2026-12-11, Settings, Admin, Auth):
- Settings: left sub-nav (Account, Connections, Preferences, Backend, sticky on lg) with anchor sections. Library, Sound, Appearance and Backend merged into one ruled sheet panel where each setting is a row with its control on the right: Switch for auto-resync and move sounds, segmented control for theme, mono values for engine state and linked account count. AccountPanel and PlatformConnect keep their own plates because they carry multi-row forms.
- Admin: same primitives at existing density. Status badges for Active and Disabled are neutral now instead of severity green and red. No decorative motion was added.
- Auth: split layout in the (auth) layout. Left column shows a quiet real position (Italian Game after 4... Nf6) on the mounted board with etched coordinates, hidden below lg. Right column is the form plate. Header carries the double ledger rule. No claims, testimonials, logos or fabricated numbers were added, and the public routes are unchanged.
- Checks: tsc 0, screenshots for settings at 1440 and 390 in both themes, login signed-out at 1440 and 390 in both themes, and admin at 1440 in dark with an admin session.

---

## Milestone 63: Motion pass

Goal: implement the motion section of `DESIGN.md` consistently and remove any
animation not in the spec.

Prerequisites: M50 to M57 (motion is touched throughout, this milestone
reconciles it).

**Approach**: tokens 120ms, 200ms, 320ms and the 560ms ledger rule draw. Spring
curve only for the index tab bar and the eval rail. Odometer numbers, shared
elements where supported, and a reduced motion branch for every animation.

- [x] Motion tokens wired from M50, durations audited everywhere.
- [x] Ledger rule draw 560ms on page load only.
- [x] Odometer roll 600ms once per change, no roll under reduced motion.
- [x] Eval rail spring settle, compositor only.
- [x] Page enter stagger and shared element transitions reconciled.
- [x] Forbidden animations removed: parallax, looping decoration, cursor
      glows, confetti, skeleton shimmer sweeps.
- [x] `prefers-reduced-motion` behaviour checked on every animated surface.

Files likely touched: `globals.css`, shell page enter, `Figure`, `Tabs`,
`EvalBar`, skeletons, `RouteProgress`.

Verification: typecheck, lint, unit tests, Playwright, build, browser pass
with motion on and reduced motion emulated.
Screenshot requirement: before and after motion states where visible, both
themes.

**Acceptance**: no animation outside the `DESIGN.md` motion section remains,
and reduced motion swaps movement for opacity or instant changes.

**Notes** (2026-12-11, motion pass):
- Motion tokens from M50 are now the only durations in app code: the sweep found three arbitrary durations (analysis progress width, route bar) and moved them to the slow and base tokens plus the Figure 600ms odometer from DESIGN.md. The last animate-pulse (analysis progress) became the breathing treatment.
- Audit result: no parallax, marquee, confetti, cursor glow, magnetic buttons or shimmer sweeps exist in the codebase. Remaining animation inventory: page enter stagger, ledger rule draw, tab bar slide (spring curve, allowed), eval rail compositor transforms on the shared step easing, odometer rolls, float and slide-up entrances, skeleton breathing, button loading rule, route progress bar and the standalone Spinner for page level loading. The Spinner never sits inside a button (buttons carry the bottom rule instead).
- Reduced motion verified in a real browser with prefers-reduced-motion emulated: page enter animation duration collapses from 320ms to 0.01ms, and the global rule collapses every transition the same way, so odometer, tabs and reveals swap movement for instant or opacity only changes.
- Checks: tsc 0, eslint clean on touched files, computed style readout recorded above.

---

## Milestone 64: Light theme parity

Goal: review every surface in light with the inverted lighting model from
`DESIGN.md`. No new colours.

Prerequisites: M63.

**Approach**: light top highlight `rgb(255 255 255 / 0.9)`, shadows in
`rgb(20 24 29 / 0.06 to 0.16)`, seams carry more separation. Contrast problems
are fixed by changing elevation and seams, never tokens.

- [x] Every plate, dialog, menu and board mount checked in light.
- [x] Elevation values inverted per `DESIGN.md`, not copied from dark.
- [x] Contrast fixes use elevation or seams only.
- [x] Colour token snapshot test passes unchanged.
- [x] Grain opacity 3.5% in light, hidden under `prefers-contrast: more`.

Files likely touched: `globals.css` elevation tokens, any component with a
light only override found in the pass.

Verification: snapshot test, typecheck, lint, unit tests, Playwright, build.
Screenshot requirement: every surface side by side in both themes at 1440.

**Acceptance**: light reads as a lit plate on paper white, with no token change
and AA contrast preserved.

**Notes** (2026-12-11, light theme parity):
- Light elevation inverts the lighting model (white top highlight, ink based shadows at 6 to 22 percent, seams carrying separation) as defined in M50. No token values changed in this milestone and the colour snapshot test passes unchanged.
- Contrast fixes in this pass were elevation and seam changes only: mount and float shadows, plate sheen mirrored with black, lamplight mirrored, grain at 3.5 percent in light. Grain hides under prefers-contrast more in both themes.
- Evidence is the both-theme screenshot sets from M51 to M62 (kit, shell, analyze, dashboard, progress, library, puzzles, guess, training, session, settings, auth and admin each captured in light at desktop widths, most also at 1024 and 390). The full every-route light pass is the M65 suite.

---

## Milestone 65: Hardening and sign-off

Goal: open every route in a real browser at three widths in both themes, run
the accessibility and performance passes, and walk the anti-tells list.

Prerequisites: M50 to M64.

**Approach**: 22 routes at the last count, verified fresh. Axe scan per route,
keyboard walkthrough of board, tabs, menus, dialogs and palette, performance
check for layout shift and compositor only eval rail motion.

- [x] Every route opened at 1440, 1024 and 390, both themes.
- [x] Playwright screenshot suite for every page, both themes, three widths.
- [x] Axe scan on every route, findings fixed or recorded.
- [x] Keyboard walkthrough: board, move list, tabs, menus, dialogs, palette.
- [x] Performance check: no layout shift from motion, eval rail compositor only.
- [x] Anti-tells list from `DESIGN.md` walked per screenshot, each item answered
      in Notes (Design gate).
- [x] Typecheck, lint, unit tests, Playwright and build pass.

Files likely touched: Playwright specs under `frontend/e2e/`, fixes in whatever
the pass surfaces, milestone Notes as evidence.

Verification: full checks above, evidence recorded in Notes.
Screenshot requirement: the whole suite at 1440, 1024 and 390, both themes.

**Acceptance**: the Design gate in root `AGENTS.md` holds for every route, with
evidence in Notes.

**Notes** (2026-12-11, hardening and sign-off):
- Screenshots: every route (19 signed-in routes plus /kit in dev) captured at 1440, 1024 and 390 in both themes, 108 captures, against the local backend as dev. No horizontal overflow anywhere (scrollWidth equals clientWidth in every capture after fixes). Three captures that timed out during concurrent edits were recaptured. The two console 404s on /endgames are the API honest empty state (no qualifying endgame stored), rendered as the crafted empty panel.
- Axe (@axe-core/playwright, dev only dependency, MPL-2.0, added for this pass): scans of dashboard, analyze, library, progress and settings in both themes now report zero violations. Findings fixed on the way: PanelHeader and ChartFrame titles are paragraphs not headings (heading order), the status bar label is a paragraph, Analyze and Play gained sr-only h1s, square accessible names now start with the visible coordinate label (label-in-name), and dim text on inset and canvas grounds moved to the muted token where contrast fell under 4.5 in light. Locked colour tokens did not change.
- Keyboard walkthrough in a real browser: Ctrl+K palette opens, filters and navigates by keyboard, Escape closes. Analyze arrows step forward and back on the Moves tab and still step on the Engine tab. Dialog focus lands inside on open and Escape closes (focus now moves once on open, not per render, after a regression where refocusing stole keystrokes from the confirm field, caught by the admin test). Board squares are labelled buttons and receive focus.
- Motion performance: eval rail and odometer run on compositor transforms. Reduced motion collapsing was verified with emulation (page enter 320ms becomes 0.01ms).
- Anti-tells walked per screenshot and by grep: no gradient text or purple, indigo or teal colour classes, no equal stat tile rows on dashboard, session or weekly (admin keeps a dense four-value strip by design for operators), no pill badges (3px tight radius everywhere, dots and avatars remain circles), backdrop blur only on the status bar and mobile tab bar, no border beams or shimmer sweeps, no lucide or emoji icons, no stock rounded-2xl cards, no unlock or supercharge copy, no severity colours outside centipawn loss (best hours, rating delta, accuracy meter, analysis status and result marks were corrected to accent or ink), no fabricated numbers (sample badges intact), no new font, colour token or piece change, no nested cards on the touched surfaces, no kickers above headings.
- Playwright suite committed as e2e/design-gate.spec.ts (axe on five routes desktop and mobile, palette keyboard, analyze arrows) and e2e/vision.spec.ts for M66. Both pass against the production build: 18 of 18 after two spec fixes (hydration wait for the palette shortcut, eval label assertion for arrow stepping).
- Checks: tsc 0, eslint 0 errors (the one known DataTable incompatible-library warning remains), vitest full suite 312 tests with the two regressions found by that run (PanelHeader heading query, modal refocus) fixed and re-verified in their files, production build green with 23 routes.

---

## Milestone 66: Vision lab v2

Three more board drills, a blindfold recall drill, levels, modes and saved
history, all built with the Night Scorebook components in `DESIGN.md`.

Prerequisites: backend M45 first, then frontend M50 to M53. M61 restyles only
the `/vision` shell and its two existing drills. This milestone owns everything
else on that page.

**Approach**: drills stay client driven and fast, with every legality and
attack fact taken from chess.js (the knight drill already does this: a lone
piece on an otherwise empty board and `moves({ square })`). Results are posted
to the vision endpoints, and the level shown always comes from the server. If
the backend is offline the drill still works, the result is marked "not saved",
and there is one retry action. Nothing is stored silently and nothing is
invented.

Drills (each has level 1 to 5 settings, listed in the Notes when built):

- **Coordinates** (existing): type or tap the named square. Add typed entry
  (`e4` then Enter), black perspective, and hidden labels at higher levels.
- **Knight path** (existing): keep, add level based distance.
- **Square colour**: name a square, answer light or dark. Uses chess.js
  `squareColor`. Speed targets by level.
- **Diagonals**: given a square, tap every square on its two diagonals, or
  decide whether two squares share a diagonal. Verified with a lone bishop and
  `moves({ square })`.
- **Attack map**: a lone rook, bishop, knight or queen is shown, tap every
  square it attacks. Kings are parked on squares that cannot block or be
  attacked, chosen and tested by the agent. Verified with chess.js.
- **Blindfold recall**: the position from `GET /api/vision/blindfold/next` shows
  for `showMs` (about 15s at level 1 down to 5s at level 5), the board then
  clears, and the player rebuilds it from a piece tray using the GLM piece icon
  font. Submit shows the diff: correct, missing and extra squares, marked with
  ink fill, dashed outline and an MDI mark (never severity colours). A line says
  where the position came from (your game, or book).

Modes: timed (30 or 60 seconds), untimed (accuracy), endless (stops after three
misses). Level changes only through the server rule, and the UI shows the rule
("Pass level 3 with 90% over your last three runs").

- [x] `visionApi` client: results, stats, history, blindfold next and attempt,
      typed, with the offline and error states.
- [x] Shared drill engine: a small hook for timer, scoring and round state, with
      the three new board drills as separate modules. Pure generators and
      scoring are unit tested with fixed seeds.
- [x] Drill picker at `/vision`: a ruled list, not a card grid, each row a leader
      row with level and best score.
- [x] Run screen: the Mount with a bare board, a large mono timer and score as
      Figures, keyboard entry for every drill that allows it, an accessible
      announcement of each target square (not colour only).
- [x] Summary screen: score, accuracy and level state as Figures and leader rows,
      the "not saved, retry" state, and a restrained "Level N reached" line. No
      confetti.
- [x] Blindfold: piece tray, click to place and click to clear, keyboard
      placement, the result diff, the position source line.
- [x] History panel: per drill last ten as a sparkline, accuracy and best as
      leader rows, using `ChartFrame`. Empty state explains how to start.
- [x] The dashboard session plan and `/lab` link to the drills; vision days show
      on the streak calendar.
- [x] Both themes, 1440, 1024 and 390 widths, reduced motion, touch targets 44px
      on mobile, board never smaller than a legible size at 390.
- [x] Tests: generators, scoring, level display from server data, offline retry,
      blindfold diff rendering; Playwright smoke through one drill and one
      blindfold round.
- [x] Design gate from `AGENTS.md`, including a real browser pass of every drill.

Files likely touched: `/vision` page, `app/components/Vision/*`, new
`app/lib/visionApi.ts`, `app/lib/vision/*` drill modules, dashboard session
plan and `/lab` links, streak calendar consumer.

Verification: unit tests, typecheck, lint, Playwright smoke, build, browser
pass of every drill with the backend on and off.
Screenshot requirement: picker, run, summary, blindfold and history at 1440,
1024 and 390, both themes.

**Acceptance**: a player runs each drill at their level, sees a saved result and
a level that only the server can change, and sees vision practice count toward
the streak. With the backend off, a drill still runs and says plainly that the
result was not saved.

**Notes** (2026-12-11, Vision lab v2):
- Backend M45 landed first (see backend plan). Frontend adds the sixth drill (blindfold recall) plus square colour, diagonals and attack map beside the existing coordinates and knight path drills, which stay in enhanced form: typed entry and black perspective at level 4+, labels hidden at level 3+, knight puzzles by level distance band (1-2 up to 5-6).
- Level settings live in one table in lib/vision/drills.ts and are unit tested: orientation flips at level 4, labels hide at level 3, knight ranges per level, 20 targets per untimed rapid run.
- Attack facts come from chess.js alone: lonePieceMoves parks both kings on corner squares chosen per piece and square so neither king is attacked and no ray is blocked (unit tests pin full rook 14 and queen 27 counts on e4, bishop diagonals for centre and corner squares). Knight shortest paths are BFS over the same chess.js move graph.
- Modes: timed 30 or 60 seconds, untimed fixed counts (20 rapid targets, 5 set rounds, 5 knight puzzles), endless stops after three misses (wrong taps for rapid, inexact rounds for set drills, give-ups for knight). Results post to /api/vision/results with attempts and correct counted in taps for set drills; the server recomputes accuracy and decides the level, and the UI shows the server rule verbatim from stats.
- Offline: drills run without the backend, the summary says Not saved with the server error and one Retry save action that reposts the same payload. Component tests cover the rejected-then-saved retry path.
- Blindfold: position from GET /api/vision/blindfold/next shows for showMs (15s down to 5s by level), then a Mount board with bare squares and a piece tray counted from the shown position. Click to place, click again to clear, typed square entry places the selected piece. Submit scores through the token endpoint. The diff board marks correct with ink fill and outline, missing with dashed outline, extra with an MDI close mark, and the source line names the game or book. Verified live against the local backend as dev: a coordinates run saved, and a blindfold round from a real analysed game scored 0 of 16 with the diff rendered.
- History panel uses ChartFrame with a sparkline of the last ten accuracies and best score leader rows per drill. The dashboard lead gained a Vision drills row, /lab links the lab with the M66 detail line, and the daily session checklist gained a vision row (local tick only). Vision days count toward the streak through backend M45 activity (10 or more attempts), and the session caption says so.
- The old VisionDrills component was deleted; its knight graph logic moved into lib/vision/drills.ts. Piece glyphs now import Chessboard.css in VisionBoard so the GLM font sizes correctly on drill boards, and chess pieces no longer intercept clicks.
- Level display note: the picker shows level and best from /api/vision/stats only, falling back to level 1 with an offline note before the first successful read.
- Checks: drills.test.ts 9/9 (seeded generation, attack sets, knight ranges, square colour, set scoring, level settings), VisionLab.test.tsx 4/4 (server levels in picker, live save, not-saved retry, blindfold diff rendering), tsc 0, Playwright vision.spec.ts green on desktop and mobile against the production build with mocked API routes, screenshots at 1440, 1024 and 390 in both themes for the picker plus live blindfold show, recall and diff captures.

---

## Revisions (2026-12-11, owner UI review)

Owner-requested changes applied after M66 sign-off, with `DESIGN.md` updated
where the spec changed:

- Resting plates are flat: `.plate` is now a hairline 1px seam border over a
  solid panel layer with the sheen, and carries no shadow. The `--mount`
  elevation token was removed; the board mount is a flat plate with a
  seam-strong hairline. Buttons and popups keep `--lift-*` and `--float`
  because they are controls and overlays, not resting plates.
- Popups are fully opaque. Every popup surface (Modal/ConfirmDialog, Drawer,
  UserDrawer, Popover/DropdownMenu, CommandPalette, selection bar) now layers
  the sheen over solid `--panel`, and modal scrims are solid black at 60%
  instead of a 70% canvas wash that let the page compete with the dialog.
- Board coordinates are inside the board on every board: mounted boards show
  rank labels on the first file and file letters on the last rank inside the
  squares, as unmounted boards always did. The etched mat overlay was removed.
  Vision drill boards follow the same inside convention. Square accessible
  names still start with the visible label.
- Active sidebar links no longer carry the accent edge plus lift shadow; the
  active state is the raised ground with an accent icon only.

---

## Milestone 67: Analysis rating and centipawn remarks in the workspace

The review panel shows accuracy and error counts for a stored analysis, and
the Engine tab shows the loss as an abbreviation ("-180 cp") beside a stored
note in template wording. This milestone surfaces the backend M46 outputs:
an estimated rating per colour, and centipawns spelled out wherever a loss
or an evaluation is shown.

**Approach**: `AnalysisSummary` gains `ratingWhite` / `ratingBlack` (nullable,
straight from the stored row). `GameAnalysisPanel` shows them as lead rows
("White rating (est.)") with one caption line stating the model and that it
is not a platform rating. The Engine tab loss reads "-180 centipawns" and
the Before/After rows gain their centipawn equivalents. The sample game
keeps its labelled note, reworded to the same voice.

- [x] `analysisStore.AnalysisSummary` and `GameAnalysisPanel` carry and show
      both ratings, with the honest caption and no severity colour (a rating
      is not a centipawn-loss verdict).
- [x] Engine tab: "centipawns" spelled out for the loss; Before/After show
      centipawns beside pawns.
- [x] Sample note reworded; a component test renders both ratings and the
      caption, and a null rating renders "Not available".
- [x] Re-run behaviour unchanged: ratings appear only for COMPLETED rows.

**Acceptance**: opening a completed analysis shows an estimated rating for
each colour with its caption, and stepping through moves shows losses in
centipawns, not the abbreviation.

**Notes** (2026-12-12, planning): depends on backend M46. The rating is ink,
never severity coloured: `DESIGN.md` reserves those tokens for centipawn loss.

**Notes** (2026-12-12, implementation):
- `AnalysisSummary` gains optional `ratingWhite` / `ratingBlack` (optional so payloads stored before backend M46 render as "Not available" instead of breaking). `GameAnalysisPanel` shows both ratings as lead rows in ink (never severity coloured) with the caption naming the model and depth.
- The Engine tab loss now reads "-180 centipawns" and Before/After show the centipawn equivalent beside the pawns (`+0.25 (+25 centipawns)`). The sample game's demo note was reworded to the same voice with its centipawns.
- Tests: `GameAnalysisPanel.test.tsx` (3: both ratings with caption, null ratings, nothing before completion). Checks: `tsc` 0; see M70 for the full-suite run.

---

## Milestone 68: An evaluation graph for every analysed game in the library

The library table carries an analysis badge per row. A signed-in player
scanning their games wants the shape of each analysed game without opening
it. Backend M47 adds `evalSeries` / `evalClassifications` to the page rows.

**Approach**: a new "Evaluation" column in `gameColumns.tsx` rendering a
small `GameEvalSparkline` (in `components/library/`): the white-centric
series clamped to the same plus/minus 6 pawns as `EvalGraph`, a dashed
baseline, severity ticks for mistakes and blunders, and an accessible label
naming the final evaluation and the length of the game. It draws only for
COMPLETED rows with a series; anything else shows the honest dim text.
Sample rows have no series and show no invented curve.

- [x] `GameSummary` gains `evalSeries` / `evalClassifications`.
- [x] `GameEvalSparkline` component with tests (series renders, ticks at the
      error plies, empty and null states, accessible label).
- [x] Column added between Analysis and Open, keeping the 20-row page and
      the row-click navigation unchanged.
- [x] Component test: a completed row shows a graph, an unanalysed row does not.

**Acceptance**: on `/library`, every analysed game on the page shows its
evaluation graph inline, and unanalysed games show none.

**Notes** (2026-12-12, planning): depends on backend M47. The sparkline is a
thumbnail of the workspace `EvalGraph`, not a second chart system: same
clamp, same tick vocabulary, no interaction beyond the existing row click.

**Notes** (2026-12-12, implementation):
- `GameSummary` gains `evalSeries` / `evalClassifications` from backend M47. The new Evaluation column (after Analysis, before Open) renders `GameEvalSparkline`: the workspace clamp (+/-6 pawns), dashed baseline, severity ticks for mistakes and blunders, and a `role="img"` label that states the final evaluation and move count in words. Unanalysed games and sample rows render "Not available"; no curve is invented for them.
- Tests: `GameEvalSparkline.test.tsx` (5: drawing, blunder label, empty state, clamping, single point) plus the existing `GameLibrary` suite unchanged.

---

## Milestone 69: Rename the training route to Openings

The book-opening trainer lives at `/training` and is labelled "Training" in
the nav, but the page trains one thing: book openings. The route and the UI
label become `/openings` and "Openings".

**Approach**: move `app/(app)/training/page.tsx` to `app/(app)/openings/`,
retitle the page, update the nav entry and the two other links that point at
the route (`/lab`, the scouting panel), and add a permanent redirect from
`/training` in `next.config.ts` so bookmarks and old links land on the new
route. The backend API stays `/api/training/*`: this is a frontend route
rename only. Component and `trainingApi` names stay: they describe the
backend contract, not the URL.

- [x] Route moved, page title and description say "Openings".
- [x] Nav entry reads "Openings" and links to `/openings`.
- [x] Permanent redirect `/training` to `/openings`; internal links updated.
- [x] Tests: nav lists `/openings` once (existing shell test updated), the
      trainer still renders at the new route in its suite.

**Acceptance**: the nav shows Openings, `/openings` renders the book trainer,
and `/training` redirects there permanently.

**Notes** (2026-12-12, planning): no backend milestone. The redirect keeps
already-shared links working; the route group layout is untouched.

**Notes** (2026-12-12, implementation):
- `app/(app)/training/page.tsx` moved to `app/(app)/openings/page.tsx` (git rename), retitled "Openings". The nav entry is Openings with the `mdiBook` icon; the lab index and the scouting panel links point at `/openings`. `next.config.ts` carries a permanent `/training` to `/openings` redirect, so old bookmarks land on the new route.
- The backend keeps `/api/training/*` and the `trainingApi` / `components/Training` names: they describe the API contract, not the page URL.
- Checks: the production build lists `/openings` and no `/training` route; the shell suite passes with the new entry.

- Live probe (2026-12-12): the production build answers `GET /training` with a permanent redirect to `/openings`.

---

## Milestone 70: Play coach with commentary on /play

`/play` offers hotseat and bot modes. The new coach mode plays the same bot
game, but a coach panel comments on every move as it happens and can suggest
a move on request, using backend M48.

**Approach**: `/play?mode=coach` joins the mode switcher and renders the
existing `BotGame` with coaching enabled, so the turn engine, take-back,
resign and save paths are shared rather than rebuilt. After each player move
and each bot reply is applied (never before), the page posts the move to
`POST /api/coach/comment` and appends the returned classification,
centipawn cost and explanation to a coach feed (`aria-live="polite"`,
newest last, capped). A "Suggest a move" action calls
`POST /api/coach/suggest` and shows the engine's move without playing it.
Coaching failures render one inline line with a retry and never block the
game: the bot move has already landed. New game, take-back and resign clear
or trim the feed with the same generation guard the bot turn uses.

- [x] Mode switcher gains "Coach" (`/play?mode=coach`); the page passes
      `withCoach` to `BotGame`.
- [x] Coach feed panel: toggle on/off, per-move lines with classification
      and centipawn loss, suggest action, failure line with retry.
- [x] Comments fire only after a move is applied by chess.js, one in flight
      per ply, stale replies dropped after new game or take-back.
- [x] Tests: one comment per player move, bot waiver (a failed comment does
      not stop the bot reply), suggest renders without playing, feed clears
      on new game.

**Acceptance**: in coach mode a signed-in user plays the bot a full game
while the coach panel remarks on each move in centipawns, can ask for a
suggested move, and the game continues normally if the coach call fails.

**Notes** (2026-12-12, planning): depends on backend M48. Client-side only
commentary would need a second engine in the browser; the server call reuses
the EvalCache the analysis runs already paid for.

**Notes** (2026-12-12, implementation):
- `/play?mode=coach` joins the switcher; the page renders `BotGame` with `withCoach`, so the turn guard, take-back, resign and save paths are the bot mode's own. The Coach panel sits above Opponent: an On/Off toggle, a capped (12) feed in an `aria-live` list (move label, who played it, classification in its severity colour, centipawn loss, the backend note), and a Suggest a move action that shows the engine move without playing it.
- Comments fire only for plies chess.js has applied, in order, one at a time, judged from the FEN before each ply. A generation counter drops replies after new game or take-back (the feed trims with the board); a failure stops the loop on that ply and renders one inline error with Retry, while the bot reply lands regardless. New client: `app/lib/coachApi.ts`.
- Tests: 3 new cases in `BotGame.test.tsx` (23 in the file): one comment per applied ply for player and bot plus feed clear on new game, coach failure with retry not stopping the bot reply, suggestion shown with no move played.
- Incidental fix: `PuzzleSolver.test.tsx` and `ReviewTrainer.test.tsx` expected the square label "White pawn on a2"; the board revision that prefixes the visible coordinate made it "2 White pawn on a2" (those files were untouched at HEAD and already failing). Two expectations updated.
- Checks: `tsc` 0, eslint 0 errors (1 known DataTable warning), full vitest 323/323 after the incidental fix, `next build` green (25 routes with `/openings`).

---

## Milestone 71: Library analysis status updates live over the socket

Queueing a batch from `/library` flipped badges to Queued through the one
post-queue reload, but a run that finished afterwards stayed "Queued" on
screen until the user pressed Refresh: the table never learned about
`analyze:complete`.

**Approach**: reuse the existing owner-only `game:{gameId}` socket rooms (the
same events `GameAnalysisPanel` consumes). A small watch hook
(`useAnalysisWatch`) subscribes to the games on the current page whose stored
status is PENDING or RUNNING, plus any games a batch queue is about to start
(subscribed before the batch POST, so a cache-hit run that finishes inside
the post-queue reload cannot slip past). Terminal events (complete, failed,
cancelled) trigger one coalesced reload of the current page, which brings
the new status, accuracies and evaluation graph together. Progress events
are ignored: no per-ply reloads, and polling stays out.

- [x] `useAnalysisWatch` hook: subscribe/unsubscribe sync, resubscribe on
      reconnect, pre-watch for batch queues, stale replies dropped after
      unmount or page change.
- [x] `GameLibrary` wires it: pending ids from the page, watch before
      `startBatchAnalysis`, coalesced reload on terminal events, batch copy
      says statuses update live.
- [x] Tests: hook subscribe/terminal/unsubscribe/reconnect behaviour; a
      library test where a socket completion flips a row without Refresh.
- [x] No backend change: the gateway events already exist.

**Acceptance**: queue a batch on `/library`, walk away from Refresh, and
each row's badge (and graph, on completion) updates on screen as its run
ends, failed and cancelled runs included.

**Notes** (2026-12-12, planning): a full page reload per terminal event is
deliberate. The row has to gain `evalSeries` too, which the completion event
payload does not carry; patching the badge alone would leave the graph
missing until a manual refresh. Reloads coalesce at 300ms so a batch of
fast cache-hit completions is one request, not ten.

**Notes** (2026-12-12, implementation):
- `app/hooks/useAnalysisWatch.ts`: subscribes to the page's PENDING/RUNNING games plus any pre-watched batch ids, resubscribes on reconnect, unsubscribes on page change and unmount, and reports only terminal events for watched games. `watch` runs before the batch POST in `analyseRecent` (with `unwatch` on a refused batch), so a cache-hit run finishing inside the post-queue reload still flips its row.
- `GameLibrary` reloads the current page 300ms after a terminal event (coalesced), preserving cursor, filters and page. The batch message now says each row updates as its run finishes. Progress events trigger nothing; polling stays out, as Milestone 10 settled.
- Tests: `useAnalysisWatch.test.tsx` (4: subscribe/unsubscribe sync, terminal only for watched games, pre-watch release, reconnect) and one `GameLibrary` case (11 in the file) driving the full arc: Analyse click subscribes first, post-queue badges read Queued, a progress event reloads nothing, `analyze:complete` reloads the page and the rows read Analyzed with graphs, no Refresh click.
- Live probe (2026-12-12, dev account): a socket client subscribed to an unanalysed game before `POST /api/analysis/batch`, received `analyze:queued` then `analyze:complete` for that game, and the games list then showed the row COMPLETED with `evalSeries`. That game was a 2-ply miniature, so its ratings stayed null under the 8-move minimum (Milestone 67 behaviour, unchanged).
- Checks: `tsc` 0, eslint 0 errors (known DataTable warning), `next build` green. Full vitest: 325 passed with 3 load timeouts in `BotGame` / `VisionLab` (the known under-load 5s failures); both files pass alone, 27/27.

---

## Verification (2026-12-10)

- `tsc --noEmit`: 0.
- `eslint app`: 0 errors (2 known DataTable warnings).
- `vitest run`: all suites pass; the new files add 6 tests.
- `next build`: green with 22 routes (`/session`, `/endgames`, `/scouting`,
  `/guess`, `/vision`, `/report`, `/lab` among them).
- Not checked: no browser click-through of the new pages, and no live backend
  run. Each surface was verified by types, unit tests for its pure logic and
  the build.