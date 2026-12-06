# Load sanity: concurrent analysis

## Design under test

- Stockfish pool: `ENGINE_POOL_SIZE` workers (default 2), one position each.
- `AnalysisQueueService`: concurrency **1** — game analyses run strictly one
  after another (the engine pool already multiplexes the 2N evals inside a
  single game analysis).
- REST runs stream per-ply progress to the `game:{gameId}` socket room, so
  queued games show 0% until their turn — by design, not a stall.

## How to run (needs Postgres + a Stockfish binary)

```bash
docker compose up -d
npx prisma migrate deploy
npm run start:dev &
# seed 5 analyzed games, then fire 5 concurrent runs and time them:
for i in 1 2 3 4 5; do
  time curl -s -X POST "http://localhost:3001/api/analysis/<gameId>/run?depth=14" &
done; wait
```

## What to expect

- All 5 runs complete; queue logs show `Queueing analysis job` for jobs
  2–5 and `Finished analysis job … in Nms` in FIFO order.
- Wall-clock ≈ sum of single-game times (serial queue). Per-game speedup
  comes from `EvalCache`: re-running the same 5 games should be ~5–10x
  faster with `cacheHitRate` → 1 (only new FENs hit the engine).
- Pool saturation symptom: per-ply latency rises when two *ad-hoc* WS
  analyses race a queued run — the pool FIFO is fair, so no starvation, but
  consider raising `ENGINE_POOL_SIZE` (memory: `POOL × HASH_MB`) before
  raising queue concurrency.

## Limits (not load-tested here)

No live engine/DB exists in agent environments, so the numbers above are
operational guidance, not measured results. `analysis-queue.service.spec.ts`
covers the queue mechanics (serialization, coalescing, error propagation)
without an engine. Re-run the procedure above on staging before promising
SLAs.
