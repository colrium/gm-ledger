-- DropIndex
DROP INDEX "Game_platform_externalId_key";

-- DropIndex
DROP INDEX "PlatformAccount_platform_username_key";

-- CreateIndex
CREATE INDEX "Game_platform_externalId_idx" ON "Game"("platform", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "Game_accountId_externalId_key" ON "Game"("accountId", "externalId");

-- CreateIndex
CREATE INDEX "PlatformAccount_platform_username_idx" ON "PlatformAccount"("platform", "username");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformAccount_userId_platform_username_key" ON "PlatformAccount"("userId", "platform", "username");

