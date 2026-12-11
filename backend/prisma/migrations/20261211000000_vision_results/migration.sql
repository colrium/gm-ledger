-- CreateEnum
CREATE TYPE "VisionDrill" AS ENUM ('COORDINATES', 'KNIGHT_PATH', 'SQUARE_COLOR', 'DIAGONALS', 'ATTACK_MAP', 'BLINDFOLD');

-- CreateEnum
CREATE TYPE "VisionMode" AS ENUM ('TIMED', 'UNTIMED', 'ENDLESS');

-- CreateTable
CREATE TABLE "VisionResult" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "drill" "VisionDrill" NOT NULL,
    "level" INTEGER NOT NULL,
    "mode" "VisionMode" NOT NULL,
    "attempts" INTEGER NOT NULL,
    "correct" INTEGER NOT NULL,
    "score" INTEGER NOT NULL DEFAULT 0,
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VisionResult_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VisionResult_userId_drill_createdAt_idx" ON "VisionResult"("userId", "drill", "createdAt");

-- CreateIndex
CREATE INDEX "VisionResult_userId_createdAt_idx" ON "VisionResult"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "VisionResult" ADD CONSTRAINT "VisionResult_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
