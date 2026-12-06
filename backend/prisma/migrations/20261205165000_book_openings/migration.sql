-- A repeated eco+name can describe a different move order (a transposition),
-- so the move list is part of the opening's identity.
DROP INDEX "Opening_eco_name_key";

-- Existing rows come from the hand-written detection seed.
ALTER TABLE "Opening" ADD COLUMN "source" TEXT NOT NULL DEFAULT 'seed';

CREATE UNIQUE INDEX "Opening_eco_name_moves_key" ON "Opening"("eco", "name", "moves");
CREATE INDEX "Opening_name_idx" ON "Opening"("name");
