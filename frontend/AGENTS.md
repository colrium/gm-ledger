# GML Frontend: AGENTS.md

Conventions and rules for coding agents working in `frontend/`.
Read the root [`AGENTS.md`](../AGENTS.md) first for repo-wide workflow.

## Stack

- **Next.js 16 (App Router) + React 19** (React Compiler enabled in `next.config.ts`).
- **Tailwind CSS v4** (via `@tailwindcss/postcss`): prefer Tailwind utilities
  over new custom CSS; custom board styling lives in
  `app/components/Chessboard/Chessboard.css`.
- **chess.js**: all chess rules (see hard rules below).
- **Zustand** for global UI state (`app/store/store.ts`).
- **Socket.IO client** for live backend events (`app/utils/socket.ts`).
- **@mdi/react + @mdi/js** for every UI icon except the board pieces
  (Material Design Icons, imported as SVG paths).

## Hard rules

1. **chess.js is the single source of truth for all chess logic.** Move
   generation, legality, check/checkmate/stalemate/draw detection, FEN and PGN
   handling must come from `chess.js`. Never write custom board/position/move
   validation. A past iteration had hand-rolled logic in `app/core/` (Board,
   Square, pieces): it was deleted; do not resurrect it.
2. **Pieces render with the GLM piece icon font** (`GLM-Piece-Icons-Default`
   @font-face + `.icon-*` classes in `app/globals.css`). Use
   `app/components/Chessboard/PieceComponent.tsx`; do not introduce image-based
   piece sets.
3. **UI icons come from `@mdi/js` with `@mdi/react`** (the default icon
   package). Import the `mdi*` SVG path, then render it:

   ```tsx
   import Icon from "@mdi/react";
   import { mdiAccount } from "@mdi/js";

   <Icon path={mdiAccount} title="User Profile" size={1} color="red" />;
   ```

   A numeric `size` is in em (`size={1}` draws a 24px icon at a 16px base);
   keep the `shrink-0` class where the icon sits in a flex row. Board pieces
   are the only exception: they stay on the GLM font. No other icon package,
   no inline `<svg>` icon, no emoji glyph.
4. Server components by default; add `"use client"` only where interactivity
   or browser APIs are needed.
5. TypeScript strict mode is on. No `any` without a justification comment.
6. Avoid em dashes and unnecessary explanatory dashes in UI copy, comments,
   documentation, and agent responses. Prefer direct sentences or conventional
   punctuation that preserves the intended meaning.

## Architecture map

```
app/
  core/
    types.ts             # chess.js-derived types, piece codes, themes
    ChessGameContext.tsx # React context wrapping a chess.js Chess instance
  components/
    Chessboard/          # board rendering, pieces, promotion, panels, heat
    Game/                # composed game view
    Endgames/            # endgame conversion drills
    Guess/               # guess-your-move practice
    Report/              # weekly share card
    Scouting/            # opponent repertoire and prep sheet
    Session/             # daily session runner
    Vision/              # coordinate and knight-path drills
    ui/                  # primitives, incl. metric card, gauge, palette
  store/                 # zustand stores
  utils/                 # socket client + helpers
  lib/                   # typed API clients (insightsApi among them)
```

## UI system

- Tokens live in `app/globals.css`: ink-black surfaces, one blue accent,
  board tones (`--board-light`, `--board-dark`, `--board-edge`) for the board
  and colour badges, elevation tokens (`--lift-0` to `--lift-2` and
  `--float` for buttons and popups; resting plates carry no shadow, only a
  hairline seam border) and concentric radii of tight 3, control 6, panel 10, surface
  14 and board 0. Use the radius tokens, not raw pixel radii. The title rule
  is `.accent-rule` and the double ledger rule is the `LedgerRule` component.
- Dashboard primitives are in `app/components/ui/` (metric card, sparkline,
  gauge, activity heatmap, animated counter, toast, tooltip, drawer, kbd,
  command palette). The shell mounts the palette and the toast region.
- Arc is not vendored. If it is added later, its copied files must import MDI
  icons instead of `lucide-react`, and the concentric radii stay.
  Prefer the existing `DataTable` over swapping in Arc's table.

The `ChessProvider`/`useChessGame` context owns the `chess.js` `Chess`
instance. Components consume `fen`, `history`, `makeMove`, etc. from the
context: do not create ad-hoc `Chess` instances for state that the context
already owns (read-only parsing of the current FEN for rendering is fine).

## Before you finish

```bash
npm run lint     # must pass
npm run build    # must pass (runs tsc)
```

Run both, fix what they surface, and note anything you could not fix in the
milestone's Notes section.
