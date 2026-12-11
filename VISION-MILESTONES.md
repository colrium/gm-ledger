# Vision lab v2: milestones for the plan files

Hand this file to the codebase agent. Copy the two milestones below into the
plan files in the existing format, adjusting numbers if the plans have moved
on. Same rules as everywhere: work on the current branch, do not commit unless
the user asks, no em or en dashes, no fabricated data.

Order: the backend milestone first, then the frontend milestone. The frontend
milestone also depends on the UI overhaul foundation (frontend M50 to M53) so
it is built with the new primitives, tokens and signature components. The M61
restyle of `/vision` covers only the page shell and the two existing drills.
Vision lab v2 below owns everything else on that page.

Append to `backend/docs/plan.md` after M44.

---

## Milestone 45: Vision results, levels and blindfold positions

Store vision practice, own the level rules, and serve real positions for
blindfold recall.

**Approach**: the client plays the drills and reports a result; the server
validates it, stores it and decides the player's recommended level, so a level
can never be self-declared. Blindfold recall uses positions from the player's
own analysed games, issued as a signed token, so the server scores the answer
and the answer is never sent to the client in a reusable form beyond the FEN
that was shown. All FEN handling goes through chess.js.

- [ ] Prisma: `VisionResult` (`id`, `userId`, `drill`, `level`, `mode`,
      `attempts`, `correct`, `score`, `durationMs`, `details Json?`,
      `createdAt`) with an index on `(userId, drill, createdAt)`. Drill enum:
      `COORDINATES`, `KNIGHT_PATH`, `SQUARE_COLOR`, `DIAGONALS`, `ATTACK_MAP`,
      `BLINDFOLD`. Mode enum: `TIMED`, `UNTIMED`, `ENDLESS`. Migration shipped,
      applied migrations untouched.
- [ ] `POST /api/vision/results` with a class-validator DTO: bounded
      `attempts`, `correct <= attempts`, `durationMs` within sane limits per
      drill, `level` 1 to 5. The server recomputes accuracy and rejects
      impossible rates (for example more correct answers per second than a
      human can type). Returns the stored row and the updated level state.
- [ ] Level model in one pure function: a level is passed when the last three
      results at that level for that drill average 90% accuracy or better with a
      minimum number of attempts per drill. Promotion and a one step demotion
      after three results under 60% are decided only here.
- [ ] `GET /api/vision/stats`: per drill, best score, last ten results, accuracy
      trend, current level and the rule that decides the next one (so the UI can
      state it honestly).
- [ ] `GET /api/vision/history`: cursor paginated, following the existing
      pagination conventions in `backend/docs`.
- [ ] `GET /api/vision/blindfold/next?level=`: picks a middlegame or endgame
      position from the user's own analysed games with a piece count set by
      level (about 4, 6, 8, 12, 16 pieces plus kings), returns `{ token, fen,
      showMs, source }` where `source` names the game, or `book` when the user
      has no analysed games and a book opening position is used (and says so).
      Token is an HMAC over the FEN and issue time using the existing app
      secret.
- [ ] `POST /api/vision/blindfold/attempt`: verifies the token, scores the
      placement square by square (correct, missing, extra), stores a
      `VisionResult`, returns the full diff and the level state.
- [ ] Activity: a day with at least one vision result of 10 or more attempts
      counts toward the existing activity and streak calculation. Update the
      note that says vision practice does not count.
- [ ] Swagger decorators, validation pipe unknown property rejection, throttle
      on the result endpoints.
- [ ] Jest: level promotion and demotion cases, impossible result rejection,
      stats aggregation, token tamper and expiry, blindfold scoring including
      extra pieces, activity inclusion.

**Acceptance**: a client can store a result, read per drill stats and a level,
get a blindfold position from its own games, and see vision days in the
streak.

**Notes**: (fill in on completion)

---

Append to `frontend/docs/plan.md` after M65 (the UI sign-off milestone).

---

## Milestone 66: Vision lab v2

Three more board drills, a blindfold recall drill, levels, modes and saved
history, all built with the Night Scorebook components in `DESIGN.md`.

**Approach**: drills stay client-driven and fast, with every legality and
attack fact taken from chess.js (the knight drill already does this: a lone
piece on an otherwise empty board and `moves({ square })`). Results are posted
to the vision endpoints, and the level shown always comes from the server. If
the backend is offline the drill still works, the result is marked "not saved",
and there is one retry action. Nothing is stored silently and nothing is
invented.

Drills (each has level 1 to 5 settings, listed in the Notes when built):

- **Coordinates** (existing): type or tap the named square. Add typed entry
  (`e4` then Enter), black perspective, and hidden labels at higher levels.
- **Knight path** (existing): keep, add level based distance.
- **Square colour**: name a square, answer light or dark. Uses chess.js
  `squareColor`. Speed targets by level.
- **Diagonals**: given a square, tap every square on its two diagonals, or
  decide whether two squares share a diagonal. Verified with a lone bishop and
  `moves({ square })`.
- **Attack map**: a lone rook, bishop, knight or queen is shown, tap every
  square it attacks. Kings are parked on squares that cannot block or be
  attacked, chosen and tested by the agent. Verified with chess.js.
- **Blindfold recall**: the position from `GET /api/vision/blindfold/next` shows
  for `showMs` (about 15s at level 1 down to 5s at level 5), the board then
  clears, and the player rebuilds it from a piece tray using the GLM piece icon
  font. Submit shows the diff: correct, missing and extra squares, marked with
  ink fill, dashed outline and an MDI mark (never severity colours). A line says
  where the position came from (your game, or book).

Modes: timed (30 or 60 seconds), untimed (accuracy), endless (stops after three
misses). Level changes only through the server rule, and the UI shows the rule
("Pass level 3 with 90% over your last three runs").

- [ ] `visionApi` client: results, stats, history, blindfold next and attempt,
      typed, with the offline and error states.
- [ ] Shared drill engine: a small hook for timer, scoring and round state, with
      the three new board drills as separate modules. Pure generators and
      scoring are unit tested with fixed seeds.
- [ ] Drill picker at `/vision`: a ruled list, not a card grid, each row a leader
      row with level and best score.
- [ ] Run screen: the Mount with a bare board, a large mono timer and score as
      Figures, keyboard entry for every drill that allows it, an accessible
      announcement of each target square (not colour only).
- [ ] Summary screen: score, accuracy and level state as Figures and leader rows,
      the "not saved, retry" state, and a restrained "Level N reached" line. No
      confetti.
- [ ] Blindfold: piece tray, click to place and click to clear, keyboard
      placement, the result diff, the position source line.
- [ ] History panel: per drill last ten as a sparkline, accuracy and best as
      leader rows, using `ChartFrame`. Empty state explains how to start.
- [ ] The dashboard session plan and `/lab` link to the drills; vision days show
      on the streak calendar.
- [ ] Both themes, 1440, 1024 and 390 widths, reduced motion, touch targets 44px
      on mobile, board never smaller than a legible size at 390.
- [ ] Tests: generators, scoring, level display from server data, offline retry,
      blindfold diff rendering; Playwright smoke through one drill and one
      blindfold round.
- [ ] Design gate from `AGENTS.md`, including a real browser pass of every drill.

**Acceptance**: a player runs each drill at their level, sees a saved result and
a level that only the server can change, and sees vision practice count toward
the streak. With the backend off, a drill still runs and says plainly that the
result was not saved.

**Notes**: (fill in on completion)
