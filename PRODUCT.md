# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The primary user is a self-improving online player: an amateur or club-level
player with a chess.com or Lichess account who plays frequently, wants to
understand where they lose games, and cannot afford a coach for every session.
They arrive mid-session (after a game, or during a study block) and they come
back over months, watching their own numbers change. Secondary: a player who
pays for premium and treats the app as a serious practice instrument.

Not in scope as a primary audience: coaches managing multiple students, team
or tournament administration.

## Product Purpose

GML (Grand Master Ledger) imports a player's own games from chess.com or
Lichess, analyses them server-side with Stockfish down to per-move
evaluations, and converts that raw engine data into a small number of things
the player can act on: recurring mistakes, weak openings, time-trouble habits,
and concrete improvement suggestions that become tracked coaching goals.

Success means the player recognises their own habits in the product's output and
changes behaviour between sessions. A beautiful screen that does not lead to a
reviewed game is a failure, not a win.

## Positioning

The ledger framing: a personal, cumulative, engine-verified record of where
your games were actually decided. Most chess tools answer one game at a time or
show a rating number. GML keeps the per-move evaluations across every game the
player has played, then mines them for patterns and hands back a short,
prioritized set of things to work on. A review-to-goal loop that a scoreboard
or a single-game annotator cannot offer because neither accumulates history.

## Operating Context

- Sessions are long and solo, usually in a desktop browser at a desk; phones
  are used for quick checking between games.
- The backend runs separately (NestJS + Stockfish over UCI) and analysis is
  asynchronous: the UI must make "engine still working" a first-class state,
  not an error.
- Live progress arrives over Socket.IO; a dropped backend must degrade to an
  explicit offline state rather than a broken screen.
- Games arrive three ways: synced from a linked chess.com/Lichess account,
  imported as PGN by hand, or played in the built-in board.
- Stockfish evaluations are the ground truth for "good move" and "mistake".
  Copy and severity language must stay consistent with what the engine said.
- Languages already in the codebase: English only.

## Capabilities and Constraints

Confirmed:

- Import games from chess.com and Lichess via their public APIs; manual PGN
  import; an in-app playable board.
- Server-side Stockfish analysis stored per move; eval bar, eval graph, best-move
  arrows, and blunder markers in a move-by-move workspace.
- Pattern detection, improvement suggestions, coaching goals, progress
  dashboards over rating/accuracy/patterns.
- Playable board with legal move generation, promotion, FEN in/out, undo.
- Practice and coaching features (puzzles, spaced-repetition review,
  repertoire, tilt coaching, profile bots, book opening training, admin, 2FA,
  invites) are implemented. The current work stream is the UI overhaul only.

Hard technical constraints future work must not violate:

- **chess.js is the only chess-rules engine.** No reimplemented move generation,
  legality, check/mate, FEN, or PGN logic.
- Pieces render through the `GLM-Piece-Icons-Default` icon font. No SVG, PNG, or
  sprite piece sets.
- **Colour tokens are locked** in both themes (see `DESIGN.md`). Derived tints
  of existing tokens are allowed, new hues are not.
- **Fonts are owned by the product owner.** No font is added, swapped or
  installed by agents. Components read `--font-sans` and `--font-mono`.
- UI icons are `@mdi/js` via `@mdi/react` only.
- UI components follow the library policy in `DESIGN.md` (shadcn/ui base, free
  items only, no Arc Pro, no lucide).
- Tailwind v4 utility-first; React Server Components by default, `"use client"`
  only where interaction requires it.

Confirmed product decisions:

- Dark is the primary and default experience; **light is a real, fully crafted
  second theme**, not an inverted afterthought, and stays user-toggleable with
  the choice persisted.
- Screens may be populated with synthetic demo data, provided it is clearly
  labelled as sample data and cannot be mistaken for a real player's record.
- Undecided: pricing/tiering, sharing/export of reports, mobile-native apps,
  localisation beyond English.

## Brand Commitments

- Name and wordmark: **GML, Grand Master Ledger**. "Ledger" is the product's
  organising idea and must not be quietly renamed to something sportier.
- Tone: precise, adult, unhurried, and a little severe. This is an instrument,
  not a game, and not a gamified streak app. No confetti, no trophies, no
  congratulation for opening the app.
- **The visual world is "The Night Scorebook"** (decided by the user,
  2026-12-10, superseding the 2026-10-02 "category standard, played straight"
  decision). The familiar arrangement stays: board, eval rail, panel column.
  What changes is the finish: plates with real material, ledger rules, leader
  rows, scoresheet structure, a wide gap between loud numerals and quiet text,
  and short physical motion. Same palette, same pieces. The product must not
  look like a template or like generic AI output; `DESIGN.md` lists the anti-tells.
- The piece icon font and its look are a committed part of the brand's board.

## Evidence on Hand

- A working monorepo: `frontend/` (Next.js 16, React 19, Tailwind v4, Zustand,
  Socket.IO client) and `backend/` (NestJS 11, Prisma, PostgreSQL, Stockfish).
- Documented API surface with Swagger; real endpoint behaviour exists.
- No real player accounts, real game archives, testimonials, press, benchmarks,
  ratings, or usage statistics exist in the repository. **Future work must not
  fabricate any of them.** Any numbers shown in a screenshot or demo state are
  synthetic and must be labelled.

## Product Principles

1. **The engine is the referee.** Every claim the interface makes traces to a
   stored Stockfish evaluation. Never invent, interpolate, or round a verdict.
2. **Show the decision, not the score.** A player needs to see the position they
   blew and the move they missed; a number alone is not coaching.
3. **Accumulate, then reduce.** GML's value is the long record; each screen
   should collapse that record into a short, ranked set of next actions.
4. **The board is sacred.** Analysis fidelity, legal moves, and legible pieces
   outrank decoration anywhere in the product.
5. **Working beats broken.** Analysis is slow and the backend is separate;
   pending, offline, empty, and failed states deserve the same craft as the
   success states.
6. **Quiet craft.** Premium means fewer, better-made things. One loud number per
   region, no decoration that carries no information.

## Accessibility & Inclusion

Both themes ship as first-class experiences, so every surface must be legible in
each. Keyboard operability of board navigation, the move list, tabs, menus and
dialogs is required for the tool to work during a study session. Target WCAG AA
contrast in both themes, honour `prefers-reduced-motion`, and keep touch targets
at 44px on mobile.
