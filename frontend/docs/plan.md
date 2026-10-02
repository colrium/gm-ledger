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

## Milestone 2 — Analysis workspace (board-centric)

- [ ] PGN import screen: paste PGN / upload file / load from backend by gameId
- [ ] Move list with clickable SAN pairs; jumping to any ply (chess.js `Chess` replay from start)
- [ ] Eval bar component (white-centric) synced to current ply
- [ ] Eval graph (SVG sparkline of `MoveAnalysis.evalAfter` per ply) with blunder markers
- [ ] Best-move arrow overlay from engine `bestMove` UCI at current ply
- [ ] Playback controls: ⏮ ◀ ▶ ⏭ + keyboard arrows; auto-play with speed control
- [ ] Socket integration: request analysis (`analyze:request`), render `analyze:progress`/`analyze:complete`
- [ ] Flip board, hide/show coordinates, theme picker persisted to localStorage

**Acceptance**: a user can paste a PGN, watch analysis stream in, step through
moves with eval bar/graph and best-move arrows.

**Notes**:
- (agent handoff notes go here)

---

## Milestone 3 — Platform connections & game library

- [ ] Settings → platform connection forms (chess.com / Lichess username), calls `POST /api/platforms/link` + `/sync`
- [ ] Import progress UX (optimistic list, sync result summary)
- [ ] Game library page: filter by platform/time class/result/opening; sort by date
- [ ] Game detail → "Open in analysis workspace"
- [ ] Zustand store for library state with URL-synced filters

**Acceptance**: a user connects a chess.com account, imports recent games, and
opens any of them in the analysis workspace.

**Notes**:
- (agent handoff notes go here)

---

## Milestone 4 — Progress dashboard & coaching insights

- [ ] Progress page: rating timeline chart, accuracy trend, win-rate donut
- [ ] Pattern cards from backend: top blunder squares/phases, worst openings, time-trouble stats
- [ ] Coaching goal list (create/complete) backed by `CoachingGoal`
- [ ] Suggestion feed: prioritized improvement suggestions (from backend summary + local rules)
- [ ] Empty states + onboarding checklist for new users (connect account → import → first analysis)

**Acceptance**: a returning user sees whether they're improving and what to fix next.

**Notes**:
- (agent handoff notes go here)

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
