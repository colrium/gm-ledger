-- A generated bot profile: the player's opening choices and per-phase losses.
CREATE TABLE "PlayerProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "gamesUsed" INTEGER NOT NULL,
    "openingTree" JSONB NOT NULL,
    "lossTable" JSONB NOT NULL,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlayerProfile_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PlayerProfile_userId_key_key" ON "PlayerProfile"("userId", "key");
CREATE INDEX "PlayerProfile_userId_idx" ON "PlayerProfile"("userId");

ALTER TABLE "PlayerProfile" ADD CONSTRAINT "PlayerProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
