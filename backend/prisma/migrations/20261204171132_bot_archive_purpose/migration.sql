-- CreateEnum
CREATE TYPE "AccountPurpose" AS ENUM ('SYNCED', 'BOT');

-- CreateEnum
CREATE TYPE "AnalysisOrigin" AS ENUM ('GAME', 'BOT');

-- AlterTable
ALTER TABLE "GameAnalysis" ADD COLUMN     "origin" "AnalysisOrigin" NOT NULL DEFAULT 'GAME';

-- AlterTable
ALTER TABLE "PlatformAccount" ADD COLUMN     "purpose" "AccountPurpose" NOT NULL DEFAULT 'SYNCED';

-- Existing shared rows are the archive a bot build imported into.
UPDATE "PlatformAccount" SET "purpose" = 'BOT' WHERE "scopeKey" = 'shared';

-- Runs that already analysed those rows were bot builds.
UPDATE "GameAnalysis" AS a
SET "origin" = 'BOT'
FROM "Game" g
JOIN "PlatformAccount" p ON p."id" = g."accountId"
WHERE g."id" = a."gameId" AND p."purpose" = 'BOT';

-- Cards that came from a bot build are not the player's repertoire.
DELETE FROM "ReviewCard" c
USING "MoveAnalysis" m, "GameAnalysis" a
WHERE c."moveAnalysisId" = m."id"
  AND m."analysisId" = a."id"
  AND a."origin" = 'BOT';
