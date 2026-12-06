-- AlterTable: the card's identity is the normalized position, not the raw FEN.
-- Backfill existing rows from their stored FEN before making it mandatory.
ALTER TABLE "ReviewCard" ADD COLUMN "positionKey" TEXT NOT NULL DEFAULT '';
UPDATE "ReviewCard"
SET "positionKey" = regexp_replace("fenBefore", ' [0-9]+ [0-9]+$', '')
WHERE "positionKey" = '';
ALTER TABLE "ReviewCard" ALTER COLUMN "positionKey" DROP DEFAULT;

-- DropIndex
DROP INDEX "ReviewCard_userId_fenBefore_key";

-- CreateIndex
CREATE UNIQUE INDEX "ReviewCard_userId_positionKey_key" ON "ReviewCard"("userId", "positionKey");
