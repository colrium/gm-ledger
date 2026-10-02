# GML — Grand Master Ledger

A comprehensive chess analysis platform that connects **chess.com** and **Lichess**
to track your improvement over time, surfaces key patterns in your play, and
brings **Stockfish-powered insight** into a personal coaching workflow.

The experience is designed around practical coaching use cases — understanding
*why* you lose, what to drill, and whether you're actually improving — rather
than raw data dumps.

## Repository layout

| Path       | What it is                                                                 |
| ---------- | -------------------------------------------------------------------------- |
| `frontend/` | Next.js (App Router) web app — board UI, analysis views, coaching dashboard |
| `backend/`  | NestJS API — platform imports, Stockfish analysis, progress tracking        |

## Key decisions (already made — don't relitigate)

- **chess.js is the single source of truth for chess rules** on both apps:
  move generation, legality, check/mate detection, FEN/PGN parsing. Never
  write custom board/move logic.
- **Board pieces render from the GLM piece icon font** (`GLM-Piece-Icons-Default`,
  defined in `frontend/app/globals.css`). Do not add sprite/PNG/SVG piece sets.
- **Backend stack**: NestJS 11 + Prisma + PostgreSQL + Socket.IO + Stockfish
  (UCI binary managed by a worker-pool service).
- **Monorepo docs convention**: every app has `AGENTS.md`, `README.md`,
  `docs/plan.md` and `docs/instructions.md`. Milestones in `docs/plan.md` are
  handed off to coding agents one at a time; agents check items off and leave
  notes for the next handoff.

## Quick start

```bash
# Backend
cd backend
cp .env.example .env
docker compose up -d          # PostgreSQL
npm install
npx prisma migrate dev        # create schema
npm run start:dev             # http://localhost:3001/api

# Frontend (new terminal)
cd frontend
npm install
npm run dev                   # http://localhost:3000
```

Full setup details in each app's `README.md`; agent workflow in `AGENTS.md`.
