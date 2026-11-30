-- CreateEnum
CREATE TYPE "RepertoireSource" AS ENUM ('ENGINE', 'BEST_SCORING');

-- AlterTable
ALTER TABLE "ReviewCard" ADD COLUMN     "repertoireNodeId" TEXT;

-- CreateTable
CREATE TABLE "RepertoireNode" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "fen" TEXT NOT NULL,
    "san" TEXT NOT NULL,
    "source" "RepertoireSource" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RepertoireNode_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RepertoireNode_userId_color_idx" ON "RepertoireNode"("userId", "color");

-- CreateIndex
CREATE UNIQUE INDEX "RepertoireNode_userId_color_fen_key" ON "RepertoireNode"("userId", "color", "fen");

-- AddForeignKey
ALTER TABLE "ReviewCard" ADD CONSTRAINT "ReviewCard_repertoireNodeId_fkey" FOREIGN KEY ("repertoireNodeId") REFERENCES "RepertoireNode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepertoireNode" ADD CONSTRAINT "RepertoireNode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
