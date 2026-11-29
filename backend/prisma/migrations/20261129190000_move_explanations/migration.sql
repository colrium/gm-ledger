-- Engine-grounded review note for each analysed move. Generated from the
-- run's own evaluation, best move and reply, so it is persisted with the move
-- rather than recomputed in the client.
ALTER TABLE "MoveAnalysis" ADD COLUMN "explanation" TEXT;
