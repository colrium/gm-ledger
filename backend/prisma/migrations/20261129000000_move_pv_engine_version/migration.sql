-- DropIndex
DROP INDEX "EvalCache_fen_depth_key";

-- AlterTable
ALTER TABLE "GameAnalysis" ADD COLUMN     "engineVersion" TEXT;

-- AlterTable
ALTER TABLE "MoveAnalysis" ADD COLUMN     "playedUci" TEXT,
ADD COLUMN     "pv" TEXT;

-- AlterTable
ALTER TABLE "EvalCache" ADD COLUMN     "engineVersion" TEXT NOT NULL DEFAULT 'unknown';

-- CreateIndex
CREATE INDEX "EvalCache_createdAt_idx" ON "EvalCache"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "EvalCache_fen_depth_engineVersion_key" ON "EvalCache"("fen", "depth", "engineVersion");

