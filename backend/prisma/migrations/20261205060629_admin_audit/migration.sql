-- CreateEnum
CREATE TYPE "AdminAction" AS ENUM ('ROLE_CHANGED', 'DISABLED', 'ENABLED', 'DELETED');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "disabledAt" TIMESTAMP(3),
ADD COLUMN     "disabledReason" VARCHAR(200);

-- CreateTable
CREATE TABLE "AdminAudit" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorUsername" TEXT,
    "action" "AdminAction" NOT NULL,
    "targetId" TEXT NOT NULL,
    "targetUsername" TEXT,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminAudit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AdminAudit_targetId_createdAt_id_idx" ON "AdminAudit"("targetId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "AdminAudit_actorId_createdAt_id_idx" ON "AdminAudit"("actorId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "AdminAudit_createdAt_id_idx" ON "AdminAudit"("createdAt", "id");
