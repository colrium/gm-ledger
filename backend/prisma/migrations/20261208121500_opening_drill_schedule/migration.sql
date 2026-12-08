-- A drill is now one line in one colour, with its own spaced review schedule.
-- Existing rows predate colour, so they are labelled White.

-- DropIndex
DROP INDEX "OpeningDrill_userId_openingId_key";

-- AlterTable
ALTER TABLE "OpeningDrill" ADD COLUMN     "color" TEXT NOT NULL DEFAULT 'w',
ADD COLUMN     "dueAt" TIMESTAMP(3),
ADD COLUMN     "intervalDays" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lapses" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lastOutcome" TEXT,
ADD COLUMN     "reps" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "OpeningDrill_userId_dueAt_idx" ON "OpeningDrill"("userId", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "OpeningDrill_userId_openingId_color_key" ON "OpeningDrill"("userId", "openingId", "color");
