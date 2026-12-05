-- A bot built from a synced account left that account in the library.
-- Reclassify every account a bot was built from, unless it is the owner's own
-- account: a profile exists under the owner for that username, and the
-- username is not the user's own login name.
UPDATE "PlatformAccount" a
SET "purpose" = 'BOT'
FROM "User" u
WHERE a."userId" = u."id"
  AND u."username" IS NOT NULL
  AND lower(a."username") <> lower(u."username")
  AND EXISTS (
    SELECT 1
    FROM "PlayerProfile" p
    WHERE p."scope" = u."id"
      AND p."key" = lower(a."username")
  );

-- Those games were copied into the review queue by earlier analyses.
DELETE FROM "ReviewCard" c
USING "MoveAnalysis" m, "GameAnalysis" an, "Game" g, "PlatformAccount" a
WHERE c."moveAnalysisId" = m."id"
  AND m."analysisId" = an."id"
  AND an."gameId" = g."id"
  AND g."accountId" = a."id"
  AND a."purpose" = 'BOT';
