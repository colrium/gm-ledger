-- CreateEnum
CREATE TYPE "EndgameKind" AS ENUM ('WIN', 'DRAW');

-- AlterTable
ALTER TABLE "GameAnalysis" ADD COLUMN     "ratingBlack" INTEGER,
ADD COLUMN     "ratingWhite" INTEGER;
