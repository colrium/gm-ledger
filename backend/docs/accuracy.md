# Accuracy model

GML reports per-color accuracy (0–100) for every analyzed game. This note
records the chosen formula so frontend tooltips and future agents stay
consistent.

## Chosen formula: mean per-move accuracy from win-probability loss

For each move, convert the white-centric evaluations before and after the move
into White's expected score (win percentage):

```
win%(cp) = 50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)
```

`cp` is the white-centric score in centipawns, clamped to ±2000 (mate scores
are stored as ±20 pawns ≈ ±2000). The move's accuracy is the published Lichess
decay curve applied to the **drop in win percentage points from the mover's
point of view**:

```
moveAccuracy = 103.1668 * exp(-0.04354 * |win%(before) - win%(after)|) - 3.1669
```

clamped to `[0, 100]`. A color's accuracy is the arithmetic mean of its own
moves' `moveAccuracy`, rounded to one decimal.

Because the two sides' win percentages are complements, the absolute drop is
the same for both; filtering by move parity attributes each move to the player
who made it.

## Why this model

- It is the same curve and win-probability mapping Lichess uses, so the numbers
  are comparable with a site players already know.
- The input is win-probability loss, not centipawn loss. Centipawns are unevenly
  valuable: going from +1.0 to +5.0 changes little, while +0.2 to −0.8 decides
  the game. A formula fed raw centipawn loss (as the first version of this
  module did) rated a 22-ply game with one 4.5-pawn blunder at **1.3%** and a
  well-played opponent at 42% — both wrong by tens of points.
- Moves played in already-decided positions can no longer tank a whole game:
  the win% swing is small once one side is winning.

## Comparison with site-native accuracy

- **Lichess** reports accuracy from the same win-probability model; our
  per-move curve and mean match its published formula, though Lichess applies
  its own move classification and averaging details.
- **chess.com** uses undisclosed constants and weights book moves; exact parity
  is not a goal.
- Numbers are comparable across GML games because every game uses this one
  model. Re-running an analysis recomputes accuracy with the current model;
  stored aggregates are not migrated.

## Analysis rating (estimated Elo from one game)

Each completed analysis also stores an estimated rating per colour
(`GameAnalysis.ratingWhite` / `ratingBlack`). The estimate comes from that
colour's **average centipawn loss** in the run, mapped through a fixed anchor
table by piecewise linear interpolation (`src/engine/analysis-rating.ts`):

| Average centipawn loss | 0 | 10 | 25 | 50 | 100 | 150 | 250 | 400 | 700 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Estimated rating | 2750 | 2400 | 2150 | 1900 | 1600 | 1400 | 1150 | 900 | 650 |

What this number is and is not:

- It is a single-game estimate at the run's depth. The same game analysed at
  a different depth can move it, and a short game is noise: a colour needs at
  least 8 moves in the run or the rating is null.
- It is **not** a platform rating and must not be presented as one. It is
  useful for comparing a player's own games under one model ("I played this
  loss at about 1700 level") and for nothing stronger.
- Losses beyond the table clamp to 650 rather than extrapolating; a game
  averaging over 700 centipawns lost per move is not a measurable level.
- Re-running an analysis recomputes the rating with the new run; a failed,
  cancelled or queued re-run clears it with the other aggregates.
- The anchors are a stated heuristic, calibrated to ordinary club territory
  (about 100 centipawns lost per move reads as roughly 1600). No platform
  publishes an equivalent table, so exact parity with chess.com or Lichess
  rating estimates is not a goal.

## Future work

- Weight opening-book moves or exclude them from accuracy, as chess.com does.
- Fit constants against a labeled Lichess dataset.
- Add phase-weighted accuracy (opening/middlegame/endgame splits).
