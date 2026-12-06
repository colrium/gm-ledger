/* Temporary benchmark: time N plies of a stored game at a fixed depth. */
import 'reflect-metadata';
import { Chess } from 'chess.js';
import { PrismaClient } from '@prisma/client';
import { StockfishService } from '../src/engine/stockfish.service';
import { EngineService } from '../src/engine/engine.service';

async function main() {
  const plies = Number(process.env.BENCH_PLIES ?? 40);
  const depth = Number(process.env.BENCH_DEPTH ?? 16);
  const poolSize = Number(process.env.ENGINE_POOL_SIZE ?? 2);
  const threads = Number(process.env.ENGINE_THREADS ?? 2);
  const hashMb = Number(process.env.ENGINE_HASH_MB ?? 128);

  const prisma = new PrismaClient();
  const rows = await prisma.game.findMany({ select: { pgn: true }, take: 300 });
  let chosen: string | null = null;
  for (const row of rows) {
    try {
      const chess = new Chess();
      chess.loadPgn(row.pgn);
      if (chess.history().length >= plies) {
        chosen = row.pgn;
        break;
      }
    } catch {
      /* skip unparsable */
    }
  }
  if (!chosen) throw new Error('No stored game long enough to benchmark');
  const chess = new Chess();
  chess.loadPgn(chosen);
  const moves = chess.history().slice(0, plies);

  const stockfish = new StockfishService({
    engineDepth: depth,
    engineHashMb: hashMb,
    engineThreads: threads,
    enginePoolSize: poolSize,
    stockfishPath: process.env.STOCKFISH_PATH ?? 'stockfish',
  } as never);
  await stockfish.onModuleInit();
  const engine = new EngineService(stockfish, {
    evalCache: {
      findUnique: async () => null,
      upsert: async () => ({}),
    },
  } as never);

  const started = Date.now();
  const result = await engine.analyseSanMoves(moves, depth, { skipCache: true });
  console.log(
    JSON.stringify({
      plies: moves.length,
      depth,
      poolSize,
      threads,
      ms: Date.now() - started,
      cacheHitRate: result.cacheHitRate,
    }),
  );

  await stockfish.onModuleDestroy();
  await prisma.$disconnect();
}

void main();
