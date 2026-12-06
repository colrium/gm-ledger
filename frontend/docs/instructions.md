# GML Frontend: Agent Handoff Instructions

You are picking up a milestone for the **GML frontend** (Next.js app).
Read this file top-to-bottom before writing code.

## 0. Read in order

1. [`../AGENTS.md`](../AGENTS.md): root workflow + rules
2. [`../AGENTS.md`](../AGENTS.md) → *Hard rules* section: chess.js + icon-font rules
3. [`./plan.md`](./plan.md): find your assigned milestone (first unchecked, unless told otherwise)
4. The milestone's **Notes** from previous agents (bottom of each milestone)

## 1. Non-negotiables

- **All chess rules come from `chess.js`.** Never write move validation, check
  detection, FEN/PGN parsing, or board logic yourself. If the current
  `ChessGameContext` API is missing something you need, extend the context -
  do not create parallel chess logic in a component.
- **Pieces are rendered with the GLM piece icon font** via
  `app/components/Chessboard/PieceComponent.tsx`. Never introduce SVG/PNG
  piece sets or emoji glyphs.
- **Every other UI icon uses `@mdi/js` + `@mdi/react`** (the default icon
  package): `import Icon from "@mdi/react";` and
  `import { mdiAccount } from "@mdi/js";`, then
  `<Icon path={mdiAccount} size="1rem" className="shrink-0" />`. Do not add
  another icon package or an inline `<svg>` icon.
- **Only `/login`, `/signup` and `/forgot-password` are public.** They live
  in `app/(auth)`; every other page lives in `app/(app)`, whose layout sends
  a visitor without a stored session to `/login?next=<path>`. `/admin` is
  admin-only on top of that: the session's `role` hides the nav row and
  refuses the page, and `/api/admin/*` enforces it with `AdminGuard`.
- The `Chess` instance lives in `ChessProvider`. Components must not construct
  their own mutable `Chess` for app state (a read-only parse of the current
  FEN for rendering is acceptable, as in `Chessboard`).
- TypeScript strict; no `any` without an inline justification comment.
- Prefer Tailwind utilities; board-specific CSS belongs in
  `app/components/Chessboard/Chessboard.css`.

## 2. Environment

```bash
cd frontend
npm install
npm run dev        # http://localhost:3000: verify before you start coding
```

Backend not required for Milestones 0–1. From Milestone 2 onward run the
backend (see `backend/README.md`) and set `NEXT_PUBLIC_BACKEND_URL`.

## 3. Working loop

1. Work only on the milestone you were assigned; note anything you notice for
   other milestones in the Notes section instead of expanding scope.
2. Check off each item `[x]` only after verifying it in the running app.
3. If an item is wrong or obsolete, strike it `[-]` and explain in Notes -
   do not silently delete checklist items.
4. Before finishing, run and fix:

   ```bash
   npm run lint
   npm run build
   ```

5. Append a dated entry to your milestone's **Notes** section: what was done,
   deviations from the checklist, gotchas, and pointers for the next agent.

## 4. Definition of done

- All checklist items `[x]` or `[-]` with reasons.
- `npm run lint` and `npm run build` pass.
- App runs and the milestone's acceptance bullet is demonstrably true.
- Notes section updated for the next handoff.
