# GML Frontend — Milestone Plan

Ordered milestones for the Next.js app. Agents implement **one milestone per
handoff**, check items off, and leave notes in each milestone's Notes section.
See [`../AGENTS.md`](../AGENTS.md) for the workflow and
[`instructions.md`](./instructions.md) for standing rules.

Legend: `[ ]` todo · `[x]` done (verified) · `[-]` struck through (explain why in Notes)

---

## Milestone 0 — chess.js migration & solid board foundation ✅ *done in initial setup*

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
`Chessboard` — fine for now; Milestone 2 replaces with incremental updates.

---

## Milestone 1 — App shell, routing & design system ✅ *2026-10-02*

- [x] Set up route groups: `/` (dashboard), `/play`, `/analyze`, `/progress`, `/settings`
- [x] Global layout: sidebar nav + top bar with connection status (backend health ping)
- [x] Design tokens: dark/light theme via CSS variables; Tailwind v4 theme config
- [x] Shared UI primitives: `Button`, `Card`, `Panel`, `Tabs`, `Modal`, `Spinner`
- [x] Error + loading boundaries (`error.tsx`, `loading.tsx`) for each route
- [x] Accessibility pass on board: keyboard navigation of squares, ARIA labels for pieces
- [-] ESLint rule additions: enforce `"use client"` correctness, no direct `new Chess()` outside context (custom rule or lint boundary) — *struck: react-hooks v6 flat-config rules already catch client/server misuse, and a custom no-new-Chess rule needs an internal plugin scaffold; deferred to M5 where test tooling lands. Convention documented in AGENTS.md instead.*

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

## Milestone 2 — Analysis workspace (board-centric) ✅ *2026-10-02*

- [x] PGN import screen: paste PGN / upload file / load from backend by gameId
- [x] Move list with clickable SAN pairs; jumping to any ply (chess.js `Chess` replay from start)
- [x] Eval bar component (white-centric) synced to current ply
- [x] Eval graph (SVG sparkline of `MoveAnalysis.evalAfter` per ply) with blunder markers
- [x] Best-move arrow overlay from engine `bestMove` UCI at current ply
- [x] Playback controls: ⏮ ◀ ▶ ⏭ + keyboard arrows; auto-play with speed control
- [x] Socket integration: request analysis (`analyze:request`), render `analyze:progress`/`analyze:complete`
- [x] Flip board, hide/show coordinates, theme picker persisted to localStorage

**Acceptance**: a user can paste a PGN, watch analysis stream in, step through
moves with eval bar/graph and best-move arrows.

**Notes** (2026-10-02):
- Deviations: "load from backend by gameId" deferred until M3 games library exists (needs an API client + auth context — noted there). Socket events are wired for *progress display* only; per-position evals use `POST /api/engine/evaluate` (REST) because the WS gateway analyzes full PGNs, not single FENs. Auto-play speed control folded into playback controls (⏮◀▶⏭ + arrows); no separate speed widget yet.
- Architecture: `useAnalysisStore` (zustand, `app/store/analysisStore.ts`) holds moves/currentPly/eval cache; `fenAtPly()` replays via chess.js. `usePositionAnalysis` fetches evals for positions around the current ply with a ply→eval cache so stepping is instant after first view.
- `Chessboard` gained a controlled `position` prop (view-only mode, ignores context) — play mode unchanged at `/play`.
- `BestMoveArrow`/`EvalBar`/`EvalGraph`/`MoveNav`/`PgnImport` live in `app/components/Analysis/`.
- Gotcha: eval arrows need the engine's best move for the position *before* the current ply; we read `bestMove` from the backend evaluate response (last info line).
- 2026-11-28: stored analysis is now used, closing the "load from backend by gameId" gap from the M2 deviations. `fetchStoredAnalysis`/`runAnalysis` (`app/lib/analysisApi.ts`) call `GET /api/analysis/:gameId` and `POST /api/analysis/:gameId/run`; `/analyze?gameId=` loads the game and its stored analysis together, and `evalRecordFromAnalysis` (`app/lib/evalMath.ts`) hydrates the existing `evals` map from the persisted rows — so the eval graph, per-move severity dots, before/after numbers and best-move arrow all render from the server with no per-click engine calls. `GameAnalysisPanel` (right rail, only for library games) runs/re-runs analysis and shows stored accuracy + blunder/mistake/inaccuracy counts. Live `usePositionAnalysis` remains as the fallback for games/PGNs with no stored analysis. Note the backend's `POST /run` is synchronous and returns the aggregate row without `moves`, so the   client re-reads `GET /api/analysis/:gameId` afterwards; the request gets a 10-minute timeout (depth 16 over a full game).
- 2026-11-28 (follow-up): run state is now read from the stored row instead of assumed. `applyStoredAnalysis` (`app/lib/applyStoredAnalysis.ts`) is the single place that writes a fetched row into the store and hydrates `evals` **only** when `status === "COMPLETED"` — a `FAILED` row can still carry the previous run's move rows (the backend deletes them only inside the success transaction), and a `PENDING`/`RUNNING` row has none, so hydrating either one drew a finished analysis that did not exist. `analyze/page.tsx` and `GameAnalysisPanel` both go through it. The panel now has explicit queued/running and failed branches (no accuracy numbers in either), polls an in-flight row every 4s for up to ~10 min so "running" resolves itself, and refreshes the stored state after a failed run so the old summary is not left on screen. Tests: `app/lib/applyStoredAnalysis.test.ts` (3 cases).

---

## Milestone 3 — Platform connections & game library ✅ *2026-10-02*

- [x] Settings → platform connection forms (chess.com / Lichess username), calls `POST /api/platforms/link` + `/sync`
- [x] Import progress UX (optimistic list, sync result summary)
- [x] Game library page: filter by platform/time class/result/opening; sort by date
- [x] Game detail → "Open in analysis workspace"
- [x] Zustand store for library state with URL-synced filters

**Acceptance**: a user connects a chess.com account, imports recent games, and
opens any of them in the analysis workspace.

**Notes** (2026-10-02):
- `PlatformConnect` (settings) handles link + first sync + re-sync; `GameLibrary` at `/library` (added to nav) filters by speed/text and links `Analyze →` to `/analyze?gameId=…`.
- `analyze` page consumes `gameId` via `useSearchParams` (wrapped in Suspense) and loads the PGN from `GET /api/games/:id` — falls back silently to manual import when the backend is down.
- `useAccountStore` (zustand + persist) holds linked accounts under a `dev-user` id until backend auth lands (backend M5); then swap in the real user id.
- Deviations: result filter UI ships but shows UNKNOWN until backend M3 lands user-perspective results (noted as their milestone item); URL-synced filter state simplified to plain component state — swap to `nuqs`-style searchParams sync if deep-linking filters becomes needed.
- Gotcha: `api.listGames` expects the backend `GET /api/games?accountId=…` to return an array; adjust mapping there if its response shape changes.
- 2026-11-27: the `dev-user` deferral above is closed — `useAccountStore` now binds to the signed-in backend user (see the dated note in Milestone 4).

---

## Milestone 4 — Progress dashboard & coaching insights ✅ *2026-10-02*

- [x] Progress page: rating timeline chart, accuracy trend, win-rate donut
- [x] Pattern cards from backend: top blunder squares/phases, worst openings, time-trouble stats
- [x] Coaching goal list (create/complete) backed by `CoachingGoal`
- [x] Suggestion feed: prioritized improvement suggestions (from backend summary + local rules)
- [x] Empty states + onboarding checklist for new users (connect account → import → first analysis)

**Acceptance**: a returning user sees whether they're improving and what to fix next.

**Notes** (2026-10-02):
- Deviations: charts are dependency-free inline SVG (`LineChart` in ProgressDashboard) — a win-rate *donut* simplified to a summary stat card; pattern cards render from backend data once backend M4's detection service lands (empty state now); goals persist via localStorage (`goalsStore`) instead of the `CoachingGoal` table until backend auth (M5) — swap the store methods for API calls then.
- Suggestion feed runs a local heuristic engine over the session's eval cache (blunder rate → tactics nudge, review habit) and supports "Set as goal" adoption.
- Onboarding empty states: progress page prompts to connect an account; library empty state links to settings.
- Gotcha: `progressApi` tolerates an offline backend (returns null) so the dashboard always renders; the eslint-disable on the effect dep in ProgressDashboard is intentional (load-once-on-link).
- 2026-11-27 — deferred auth integration finished (this note closed the M3 `dev-user`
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
    from props. The list is no longer persisted — the backend is the source of truth —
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
  - Gotcha: the API only boots far enough to listen when an engine is available — with
    `STOCKFISH_PATH` missing it loops on worker respawn and never answers `/api/health`.
    For frontend-only work run it with `ENGINE_POOL_SIZE=0` (engine reports `down`).

---

## Milestone 5 — Polish, testing & hardening ✅ *2026-10-02*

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
- **Bug fixed — `ChessProvider` ignored `initialFen` for move generation.** It rendered
  `initialFen` but kept `new Chess()` (start position) internally, so `makeMove` silently
  failed for any non-start position. Now `new Chess(initialFen)`. Caught by the promotion test.
- **Bug fixed — the GLM piece icon font was lost in the M0 chess.js migration.** `globals.css`
  had been reduced to Tailwind + the dark variant, so `PieceComponent` rendered empty spans
  and the board had *no visible pieces at all*. Restored the `@font-face` (base64 data URI),
  `--icon-*` codepoints, `@font-palette-values` and `.icon-*::before` rules from git history
  (commit `3603167`). `PieceComponent` now also passes the `default-theme` class that activates
  the font-palette — it had been dropped when the component was rewritten.
  **If pieces ever render blank again, check this first.**
- **Bug fixed — the board collapsed to 0px on `/analyze`.** `lg:grid-cols-[auto_320px]` gave the
  board column an `auto` track, which cannot resolve a `width: 100%` board. Changed to
  `lg:grid-cols-[minmax(0,1fr)_320px]` and gave the board column + inner wrapper definite widths.
- Performance: the 64 squares are now a memoized `<Square>` component; the grid is `useMemo`'d
  and the click handler is passed through a ref (synced in an effect — writing it during render
  trips the `react-hooks/refs` lint rule). Only changed squares re-render. Incremental FEN-diff
  rendering was not needed: the per-square memo already isolates the two squares a move touches.
- Bundle: `EvalGraph` and `LineChart` are `next/dynamic` (with `ssr: false` + Spinner fallbacks)
  and confirmed to land in separate lazy chunks. `LineChart` was extracted from
  `ProgressDashboard` into its own module so it can be split.
- Responsive audit: the board is fluid (`width: 100%`, `max-width: 640px`, `aspect-ratio: 1`,
  `container-type: inline-size`) with piece glyphs sized in `cqw`, replacing the old fixed 80px
  squares and the three fixed-size media queries (which fought the fluid board — the `@media
  (max-width: 480px)` block pinned squares to 40px). The sidebar collapses to a horizontal
  scroller below `md`, and the eval bar becomes a horizontal strip above the board below `sm`
  (geometry lives in the new `EvalBar.css`, driven by `--eval-white-share`; it follows the app's
  `.dark` class convention, not `prefers-color-scheme`).
- Verified visually at 390px and 1280px: board is exactly square, all 8 columns identical width,
  and `document.scrollWidth === clientWidth` (no horizontal overflow) on every route.

---

## Milestone 6 — Play against the bot

`/play` gains a second mode: the existing hotseat board, or a game against one
**intermediate** bot. v1 ships a single bot on purpose; the picker renders from
the backend catalog (`GET /api/bots`) so more labelled bots are catalog rows,
not UI work.

- [ ] Mode switcher on `/play`: "Two players" (today's board) / "vs Bot",
      deep-linkable as `/play?mode=bot`; hotseat behaviour unchanged.
- [ ] Bot card + setup: label, rating and one-line description from the
      catalog; choose White / Black / random; "New game" and "Resign".
- [ ] Turn engine: after a legal player move (and only if the game is not over)
      call `POST /api/bots/move` with the resulting FEN, then apply the returned
      SAN through `ChessGameContext.makeMove` so chess.js still owns legality.
      Board input is locked and a "thinking…" indicator shows while the bot
      moves; a per-game token ignores a reply that arrives after a new game,
      undo or resign.
- [ ] "Take back" undoes the player's move **and** the bot's reply, and is
      disabled while the bot is thinking.
- [ ] Orientation follows the player's colour and does not flip to the bot.
- [ ] "Save & analyse" posts the finished game through the existing
      `POST /api/games` (`source: LOCAL`) and links to `/analyze?gameId=…`;
      prompts to sign in when signed out.
- [ ] Degraded path: backend down or a engine error → inline message with a
      retry, never a silently frozen board.
- [ ] Tests: no double bot request per turn, stale reply discarded, resign/new
      game resets the turn guard, bot reply applied from SAN (illegal SAN is
      ignored rather than thrown).

**Acceptance**: a signed-in user plays a complete game against the single
intermediate bot at `/play?mode=bot` and opens the saved game in the analysis
workspace.

**Notes** (2026-11-28): plan only, not started. Keep the picker a select even
with one option, so the second and third bots are data. Do not add
client-side move generation or a WASM engine — the bot move comes from the
backend so analysis and play share one engine. The save/analyse step rides on
the existing stored-analysis hydration; no new analysis code.

---

## Milestone 7 — Solve puzzles

A tactics trainer at `/puzzles`, fed by imported Lichess puzzles and backed by
server-judged attempts (see backend Milestone 8).

- [ ] `/puzzles` route + nav entry; the board opens in solve mode — the side to
      move is the player, after the puzzle's setup move.
- [ ] Solve loop: only the player's moves are sent to
      `POST /api/puzzles/:id/attempt`; a correct move applies the server's
      opponent reply and continues; a wrong move flashes the square red, shows
      "try again", restores the position (retries counted, board never
      advances on a wrong move).
- [ ] Puzzle header: rating, theme chips, streak; theme + rating-band filters
      driving `GET /api/puzzles/next`.
- [ ] Result panel on solve/fail: the full solution replayed in SAN (via
      chess.js), "Next puzzle", and refreshed streak/rating from
      `GET /api/puzzles/stats`.
- [ ] `/progress` card: "Weakest theme → solve puzzles" deep-links
      `/puzzles?theme=…` using the existing pattern/suggestion data.
- [ ] Empty/offline states: no puzzles imported → explains
      `npm run puzzles:import` (backend Milestone 8); backend down → retry.
- [ ] Tests: solution replay through chess.js, wrong-move restore, retry
      counting, next-puzzle fetch, signed-out state.

**Acceptance**: a signed-in user solves and fails puzzles from a themed set,
stats/streak update, and the `/progress` weak-theme link opens that theme.

**Notes** (2026-11-28): plan only, not started. The frontend never judges a
solution — it posts one UCI move and renders what the server returns. Reuse
`Chessboard` in its controlled `position` mode (as `/analyze` does) instead of
the context-driven playboard, so a wrong move can be rolled back without
touching game history.

---

## Next actions — 2026-11-28 (post-M5 review)

Cross-app queue, in the review's own ranked order. This list is the review as
written — it supersedes the reconstructed list that briefly stood here (see the
reconciliation note below). An item is ticked only when its check passed.

- [x] 1. Strip `lichessToken` from `GET /api/analysis/:gameId` and `GET /api/games/:id` (S) — both used `include: { account: true }`, so hydration shipped the user's Lichess OAuth token to the browser on every workspace load. Both now return the account through `withoutAccountSecret` (the `platforms.service.ts` rule), with service tests and an over-the-wire probe.
- [ ] 2. Make run state honest: PENDING/RUNNING/FAILED/stale, and don't let a failed re-run shadow the last good result (M) — **half done**. A failed re-run no longer leaves the previous run's evals on screen (client) or its move rows in the row (server), but a stored `RUNNING` analysis still presents as "never analysed", and nothing ages out a run whose process died.
- [ ] 3. Classify with position context (S) — `classifyMove(centipawnLoss, _evalBefore, _evalAfter)` still ignores both eval arguments, so +9.0 → +6.0 scores as a BLUNDER and accuracies skew in already-decided games.
- [ ] 4. Turn `/run` into a job: 202 + status poll/stream instead of a 10-minute POST (M).
- [ ] 5. Subscribe to `game:{gameId}` and render real progress (S) — the backend emits `analyze:progress`/`analyze:complete`, but `app/utils/socket.ts` still has no caller.
- [ ] 6. Cancel an abandoned run (M) — `AnalysisQueueService` runs `concurrency = 1` with no abort path, so navigating away still burns minutes and blocks other games.
- [ ] 7. Show analysis state in the library, plus "analyse recent N" (M) — the library carries no analysis fields.
- [ ] 8. Rename `MoveAnalysis.uci` or add the played move (M, migration) — the column holds the engine's best move while reading as "the move played", and no played-move UCI is stored.
- [ ] 9. Key `EvalCache` and record engine version (and depth) on `GameAnalysis` (M) — `@@unique([fen, depth])` lets a Stockfish upgrade mix old and new scores inside one game.
- [ ] 10. Surface the PV/engine line per move (M) — the PV is computed and cached, then dropped at persist time.
- [ ] 11. Eval-cache eviction/TTL (S) — every analysis adds ~2 rows per ply forever with no cap.
- [ ] 12. "Next mistake" navigation (S) — the graph has severity dots, but jumping between blunders is manual.
- [ ] 13. One end-to-end test: seed a game → run → reload → graph hydrated (M) — still absent; the manual run recorded below is not a test.
- [ ] 14. Reuse each ply's `evalAfter` as the next ply's `evalBefore` (S) — the loop still evaluates `fens[ply]` and `fens[ply + 1]` per ply, so the same position is analysed twice.
- [ ] 15. Stop collapsing 401/500 into "no analysis" in `fetchStoredAnalysis` (S) — it returns null for every non-OK response, so an outage renders exactly like an unanalysed game.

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
  rendered `M 5.5 2.5 L 5.5 4.24 Q 5.5 4.5 5.24 4.5 L 4.78 4.5` — a right angle
  from f6 to e4, stroke `--best`. Added the demo ply's suggestion (12.Nc3, legal
  there, resolved by chess.js) so a knight arrow is drawn where the workspace
  lands. Any ply the workspace can open on needs its own entry.
- **Local database URL.** `backend/.env` still carried the `postgres:postgres`
  default while the `gml-db` container is initialised as `gml:gml`, so
  `npm run start:dev` failed authentication unless `DATABASE_URL` was
  overridden on the command line. Fixed to `gml:gml` (and the split
  `DATABASE_USER`/`DATABASE_PASSWORD` fallbacks, which shadow it only when
  `DATABASE_URL` is absent).
- **Arrow position.** The arrow used `prevEval.bestMove` — the suggestion for
  the position *before* the move just played — but drew it on the board *after*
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
  `POST /api/platforms/sync` with `max: 500`: **199 imported, 0 skipped** — the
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
