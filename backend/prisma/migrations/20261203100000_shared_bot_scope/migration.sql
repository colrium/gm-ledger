-- Shared bot archives: an account (and the bot built from it) may belong to
-- nobody, so every user can replay the same public games without importing
-- them again. Existing rows keep their owner as the scope key.
ALTER TABLE "PlatformAccount" ALTER COLUMN "userId" DROP NOT NULL;
ALTER TABLE "PlatformAccount" ADD COLUMN "scopeKey" TEXT;
UPDATE "PlatformAccount" SET "scopeKey" = "userId";
ALTER TABLE "PlatformAccount" ALTER COLUMN "scopeKey" SET NOT NULL;
DROP INDEX IF EXISTS "PlatformAccount_userId_platform_username_key";
CREATE UNIQUE INDEX "PlatformAccount_scopeKey_platform_username_key" ON "PlatformAccount"("scopeKey", "platform", "username");

ALTER TABLE "PlayerProfile" ALTER COLUMN "userId" DROP NOT NULL;
ALTER TABLE "PlayerProfile" ADD COLUMN "scope" TEXT;
UPDATE "PlayerProfile" SET "scope" = "userId";
ALTER TABLE "PlayerProfile" ALTER COLUMN "scope" SET NOT NULL;
DROP INDEX IF EXISTS "PlayerProfile_userId_key_key";
CREATE UNIQUE INDEX "PlayerProfile_scope_key_key" ON "PlayerProfile"("scope", "key");
