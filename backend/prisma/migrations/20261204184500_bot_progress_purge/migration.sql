-- Daily snapshots aggregated the synced bot games too, so the progress
-- chart kept the rival's results. Delete the derived rows for owners with a
-- bot archive; POST /api/progress/backfill rebuilds them from synced games.
DELETE FROM "ProgressSnapshot" s
USING "PlatformAccount" a
WHERE s."userId" = a."userId"
  AND a."purpose" = 'BOT';
