-- AlterEnum
ALTER TYPE "MoveClassification" ADD VALUE 'GREAT';

-- AlterTable
ALTER TABLE "EvalCache" ADD COLUMN     "multiPv" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "secondBest" TEXT,
ADD COLUMN     "secondCp" INTEGER,
ADD COLUMN     "secondMate" INTEGER;
