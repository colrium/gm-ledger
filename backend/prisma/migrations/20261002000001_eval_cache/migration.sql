-- CreateTable
CREATE TABLE "EvalCache" (
    "id" TEXT NOT NULL,
    "fen" TEXT NOT NULL,
    "depth" INTEGER NOT NULL,
    "cp" INTEGER,
    "mate" INTEGER,
    "bestMove" TEXT,
    "pv" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EvalCache_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EvalCache_fen_idx" ON "EvalCache"("fen");

-- CreateIndex
CREATE UNIQUE INDEX "EvalCache_fen_depth_key" ON "EvalCache"("fen", "depth");

