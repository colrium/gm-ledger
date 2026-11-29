# GML Frontend

Next.js web app for **GML — Grand Master Ledger**, a chess analysis &
coaching platform. This app renders the board, replays/analyses games, and
visualizes improvement over time.

## Stack

- Next.js 16 (App Router) + React 19 (React Compiler on)
- Tailwind CSS v4
- **chess.js** for all chess rules (move validation, FEN/PGN, game state)
- Zustand for UI state
- Socket.IO client for live backend events
- GLM piece icon font for board pieces

## Setup

```bash
npm install
cp .env.example .env.local   # if creating environment config
npm run dev                  # http://localhost:3000
```

Environment variables:

| Variable                | Purpose                          | Default                  |
| ----------------------- | -------------------------------- | ------------------------ |
| `NEXT_PUBLIC_BACKEND_URL` | Backend HTTP/WebSocket URL      | `http://localhost:3001`  |

## Architecture

```
app/
  core/
    types.ts             # chess.js-derived types (pieces, colors, themes)
    ChessGameContext.tsx # owns the chess.js Chess instance; exposes game API
  components/
    Chessboard/          # board grid, squares, icon-font pieces, promotion dialog
    Game/                # composed view: board + position info + history + FEN
  store/                 # zustand stores (openings selection, UI state)
  utils/socket.ts        # Socket.IO (bearer-token handshake) for analysis progress
```

### How the board works

- `ChessProvider` (in `app/core/ChessGameContext.tsx`) holds one `chess.js`
  `Chess` instance and exposes: `fen`, `history`, `makeMove`, promotion
  handling, `undo`, `reset`, `loadFen`, orientation controls.
- `Chessboard` renders from the current FEN and forwards click-intent to the
  context. All legality checks are chess.js's.
- Pieces are rendered by `PieceComponent` using the `GLM-Piece-Icons-Default`
  icon font (classes `icon-pawn`, `icon-knight`, … defined in
  `app/globals.css`).

## Scripts

| Script          | What it does            |
| --------------- | ----------------------- |
| `npm run dev`   | Dev server on port 3000 (Turbopack) |
| `npm run dev:webpack` | Dev server using webpack instead of Turbopack |
| `npm run build` | Production build (tsc)  |
| `npm run lint`  | ESLint                  |
| `npm start`     | Serve production build  |

### Turbopack and network drives

`npm run dev` uses Turbopack, which panics with
`TurbopackInternalError: Invalid argument (os error 22)` when the project
lives on a filesystem that lacks full POSIX semantics — notably NTFS/exFAT
drives mounted through FUSE (check with `findmnt -T . -o FSTYPE`; `fuseblk`
is the tell). `next build` and `next dev --webpack` both work fine.

If you see that panic, use `npm run dev:webpack`, or move the repo to a
native Linux filesystem (e.g. under `$HOME`).
