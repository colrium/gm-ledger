-- AlterTable
ALTER TABLE "PlatformAccount" ADD COLUMN     "lastSyncAt" TIMESTAMP(3),
ADD COLUMN     "lastSyncExternalId" TEXT,
ADD COLUMN     "lichessToken" TEXT;

