# Accuracy model

GML reports per-color accuracy (0–100) for every analyzed game. This note
records the chosen formula so frontend tooltips and future agents stay
consistent.

## Chosen formula: exponential decay on average centipawn loss

For each color, let `avgCpl` be the mean centipawn loss over that color's
moves (see `EngineService.analyseSanMoves`):

```
accuracy = 103.1668 * exp(-0.04354 * avgCpl) - 3.1669
```

clamped to `[0, 100]` and rounded to one decimal.

## Why this model

- This is the public "Game Review" style curve popularized by Lichess/
  chess.com tooling analyses: perfect play → ~100, a 10cp average slip →
  ~64, 50cp → ~9. It punishes early blunders heavily and is forgiving of
  sub-10cp inaccuracies, matching player intuition.
- It needs only centipawn loss per move (no win-percentage model), so it
  works uniformly for positions with and without mate scores (mate evals are
  clamped to ±20 pawns before loss computation).

## Comparison with site-native accuracy

- **Lichess** uses a win-%-based model (`expected points` deltas), which is
  more sensitive in decisive positions and less sensitive in dead-drawn ones.
- **chess.com** uses a similar CPL-decay curve with undisclosed constants.
- Ours tracks chess.com-style numbers within a few points on quiet games and
  diverges (lower) in sharp games where mate-score clamping dominates. That
  is acceptable for v1: trends and cross-game comparison remain meaningful
  because every game uses the same curve.

## Future work

- Fit constants against a labeled Lichess dataset.
- Add phase-weighted accuracy (opening/middlegame/endgame splits).
