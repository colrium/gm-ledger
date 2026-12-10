# AGENTS.md: GML root

Instructions for coding agents working anywhere in this repository.

## Project context

GML (Grand Master Ledger) is a chess analysis & coaching platform:
- Imports games from **chess.com** and **Lichess** via their public APIs.
- Runs **Stockfish** analysis server-side and stores per-move evaluations.
- Surfaces patterns (recurring blunders, weak openings, time-trouble) and
  generates **improvement suggestions** in a coaching workflow.

Two apps live in this repo:

| App        | Path        | Stack                                     |
| ---------- | ----------- | ----------------------------------------- |
| Frontend   | `frontend/` | Next.js 16 (App Router), React 19, Tailwind v4, Zustand, Socket.IO client, chess.js |
| Backend    | `backend/`  | NestJS 11, Prisma, PostgreSQL, Socket.IO, Stockfish (UCI), chess.js |

## Non-negotiable rules

1. **chess.js is the only chess-rules engine.** Never reimplement move
   generation, legality, check/mate, FEN or PGN logic. If something is missing,
   extend a thin wrapper around chess.js, not a parallel implementation.
2. **Pieces render via the GLM piece icon font** (`GLM-Piece-Icons-Default` in
   `frontend/app/globals.css`). No SVG/sprite/PNG piece sets.
3. **UI icons use `@mdi/js` with `@mdi/react`**, the default icon package.
   Import the `mdi*` SVG path and render it:

   ```tsx
   import Icon from "@mdi/react";
   import { mdiAccount } from "@mdi/js";

   <Icon path={mdiAccount} title="User Profile" size={1} color="red" />;
   ```

   A numeric `size` is in em (`size={1}` is a 24px icon at a 16px base), so
   pass a rem string such as `size="0.875rem"` to keep a pixel size, and keep
   `shrink-0` inside flex rows. Board pieces are the only exception. No other
   icon package, no inline `<svg>` icon, no emoji glyph.
4. **Only `/login`, `/signup` and `/forgot-password` are public.** They live
   in `frontend/app/(auth)`; everything else lives in `frontend/app/(app)`,
   whose layout sends a visitor without a stored session to
   `/login?next=<path>`. `/admin` is admin-only as well: the session's `role`
   hides the nav row and refuses the page, and `/api/admin/*` enforces it
   with `AdminGuard`.
5. Follow each app's own `AGENTS.md` for app-specific conventions.
6. Never commit `.env` files or secrets. Templates live in `.env.example`.
7. Keep changes minimal and focused; run the app's typecheck/build/tests
   before declaring a task done.
8. Avoid em dashes and unnecessary explanatory dashes in UI copy, code
   comments, documentation, and agent responses. Use direct sentences, commas,
   colons, or parentheses when they communicate the idea more clearly.

## UI system: "tournament hall at night"

- Ink-black surfaces (canvas, panel, raised, inset), one blue accent and a
  severity ramp. Board tones (`--board-light`, `--board-dark`,
  `--board-edge`) appear only on the board and on badges that name a colour.
- Radii: 20 on cards, 16 on panels, 12 on controls (`--radius-card`,
  `--radius-panel`, `--radius-control`). Hairline seams, never shadows.
- Numbers are tabular; counters tick, panels ease in, pieces never bounce.
  Respect `prefers-reduced-motion`.
- The dashboard primitives (metric card, sparkline, gauge, activity heatmap,
  animated counter, toast, tooltip, drawer, command palette, kbd) live in
  `frontend/app/components/ui/` and use MDI icons.
- Arc is a shadcn-registry library. This repo did **not** vendor it: the same
  patterns were rebuilt natively so no `lucide-react` or second icon package
  enters the tree. If Arc is added later, swap its lucide imports for MDI in
  every copied file, keep the 12/16/20 radius overrides, and record the change
  in `frontend/AGENTS.md`.

## Documentation system (per app)

Each app directory contains:

- `AGENTS.md`: conventions + agent-specific rules for that app.
- `README.md`: human-facing setup & architecture docs.
- `docs/plan.md`: **milestone plan**, an ordered list of milestones, each with
  a task checklist. This is the unit of work handed off to agents.
- `docs/instructions.md`: the standing instructions an agent reads *first*
  when picking up a milestone.

## Milestone workflow (how handoff works)

1. Read the app's `docs/instructions.md`, then `docs/plan.md`.
2. Claim the **first unchecked milestone** (or the one assigned to you).
3. Implement each checklist item; check items off with `[x]` as you complete
   and verify them.
4. Append implementation notes to the milestone's **Notes** section: what was
   done, deviations, gotchas for the next agent.
5. If a checklist item turned out to be wrong or unnecessary, don't silently
   delete it; strike it through with a note explaining why.
6. Never mark an item complete without the relevant check passing
   (typecheck/build/tests as applicable).
7. Update this file's sibling docs only when the milestone requires it.

## Git

- Branch-per-milestone from `dev/*` when possible; keep commits scoped to the
  milestone.
- Do not commit generated artifacts (`node_modules`, `dist`, `.next`, coverage).
