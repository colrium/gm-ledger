-- Per-user practice over one book opening.
CREATE TABLE "OpeningDrill" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "openingId" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "correct" INTEGER NOT NULL DEFAULT 0,
    "wrong" INTEGER NOT NULL DEFAULT 0,
    "completed" INTEGER NOT NULL DEFAULT 0,
    "lastTrainedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OpeningDrill_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "OpeningDrill_userId_openingId_key" ON "OpeningDrill"("userId", "openingId");
CREATE INDEX "OpeningDrill_userId_lastTrainedAt_idx" ON "OpeningDrill"("userId", "lastTrainedAt");

ALTER TABLE "OpeningDrill" ADD CONSTRAINT "OpeningDrill_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OpeningDrill" ADD CONSTRAINT "OpeningDrill_openingId_fkey"
    FOREIGN KEY ("openingId") REFERENCES "Opening"("id") ON DELETE CASCADE ON UPDATE CASCADE;
