-- Confidence calibration: the player can state a confidence before solving.
ALTER TABLE "PuzzleSolveSession" ADD COLUMN "confidence" INTEGER;

-- Endgame lab: judged conversion attempts on the player's own endgames.
CREATE TABLE "EndgameAttempt" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "ply" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "result" TEXT NOT NULL,
    "scoreCp" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EndgameAttempt_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EndgameAttempt_userId_createdAt_idx" ON "EndgameAttempt"("userId", "createdAt");
CREATE INDEX "EndgameAttempt_gameId_ply_idx" ON "EndgameAttempt"("gameId", "ply");

ALTER TABLE "EndgameAttempt" ADD CONSTRAINT "EndgameAttempt_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
