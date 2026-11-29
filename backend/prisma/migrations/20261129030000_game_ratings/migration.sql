-- Player ratings from the platform payload / PGN Elo headers, so the
-- progress dashboard can chart the user's own rating over time.
ALTER TABLE "Game" ADD COLUMN "whiteRating" INTEGER;
ALTER TABLE "Game" ADD COLUMN "blackRating" INTEGER;