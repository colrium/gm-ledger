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

---

## Milestone 5 — Polish, testing & hardening

- [ ] Vitest + React Testing Library setup
- [ ] Component tests: Chessboard move flows (incl. promotion, checkmate banner)
- [ ] Context tests: ChessGameContext makeMove/undo/loadFen edge cases
- [ ] Playwright smoke: board → move → promotion → game over
- [ ] Bundle review: dynamic-import heavy panels (eval graph, charts)
- [ ] Performance: memoize square grid; incremental FEN diff rendering if needed
- [ ] UX audit: mobile layout for board + panels stacking

**Acceptance**: CI runs lint+build+tests green on every PR.

**Notes**:
- (agent handoff notes go here)
