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
3. Server components by default; add `"use client"` only where interactivity
   or browser APIs are needed.
4. TypeScript strict mode is on. No `any` without a justification comment.
5. Avoid em dashes and unnecessary explanatory dashes in UI copy, comments,
   documentation, and agent responses. Prefer direct sentences or conventional
   punctuation that preserves the intended meaning.

## Architecture map

```
app/
  core/
    types.ts             # chess.js-derived types, piece codes, themes
    ChessGameContext.tsx # React context wrapping a chess.js Chess instance
  components/
    Chessboard/          # board rendering, pieces, promotion, panels
    Game/                # composed game view
  store/                 # zustand stores
  utils/                 # socket client + helpers
```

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
