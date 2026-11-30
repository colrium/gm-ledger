-- One server-owned solve session per puzzle attempt. PuzzleAttempt remains the
-- event history; this table is what makes duration, hint usage and a single
-- completion trustworthy. Additive: no existing row is reinterpreted.

CREATE TYPE "PuzzleSessionStatus" AS ENUM ('ACTIVE', 'SOLVED', 'ABANDONED');

CREATE TABLE "PuzzleSolveSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "puzzleId" TEXT NOT NULL,
    "status" "PuzzleSessionStatus" NOT NULL DEFAULT 'ACTIVE',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "step" INTEGER NOT NULL DEFAULT 1,
    "wrongMoves" INTEGER NOT NULL DEFAULT 0,
    "hintLevel" INTEGER NOT NULL DEFAULT 0,
    "durationMs" INTEGER,

    CONSTRAINT "PuzzleSolveSession_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PuzzleSolveSession_userId_status_idx" ON "PuzzleSolveSession"("userId", "status");
CREATE INDEX "PuzzleSolveSession_userId_startedAt_idx" ON "PuzzleSolveSession"("userId", "startedAt");
CREATE INDEX "PuzzleSolveSession_puzzleId_idx" ON "PuzzleSolveSession"("puzzleId");

ALTER TABLE "PuzzleSolveSession" ADD CONSTRAINT "PuzzleSolveSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PuzzleSolveSession" ADD CONSTRAINT "PuzzleSolveSession_puzzleId_fkey" FOREIGN KEY ("puzzleId") REFERENCES "Puzzle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
