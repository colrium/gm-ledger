import { existsSync } from 'fs';
import { Chess } from 'chess.js';
import { EngineService } from '../engine/engine.service';
import { StockfishService } from '../engine/stockfish.service';

const SCHOLARS_MATE = `[Event "integration"]\n[White "a"]\n[Black "b"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0`;

function stockfishAvailable(): boolean {
  const configured = process.env.STOCKFISH_PATH;
  if (configured) {
    // An explicit path is a contract: fail loudly rather than skipping when the
    // binary is missing (e.g. a CI install step that wrote it elsewhere).
    if (!existsSync(configured)) {
      throw new Error(
        `STOCKFISH_PATH is set to "${configured}" but no file exists there`,
      );
    }
    return true;
  }
  return ['/usr/games/stockfish', '/usr/bin/stockfish'].some((c) =>
    existsSync(c),
  );
}

/**
 * End-to-end analysis against a real Stockfish binary.
 * Skipped when no binary is found; if STOCKFISH_PATH is set, a missing binary
 * fails the suite instead of skipping it.
 */
(stockfishAvailable() ? describe : describe.skip)(
  'Analysis pipeline (integration, requires Stockfish)',
  () => {
    let engine: EngineService;
    let stockfish: StockfishService;

    beforeAll(async () => {
      stockfish = new StockfishService({
        engineDepth: 10,
        engineHashMb: 64,
        engineThreads: 1,
        enginePoolSize: 1,
        stockfishPath: process.env.STOCKFISH_PATH ?? 'stockfish',
        port: 3001,
        corsOrigins: [],
        databaseUrl: '',
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any);
      await stockfish.onModuleInit();
      const evalCacheStub = {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn(),
      };
      engine = new EngineService(
        stockfish,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        { evalCache: evalCacheStub } as any,
      );
    }, 60_000);

    afterAll(async () => {
      await stockfish?.onModuleDestroy();
    });

    it('analyzes Scholar\u2019s mate and finds the mate', async () => {
      const chess = new Chess();
      chess.loadPgn(SCHOLARS_MATE);
      const result = await engine.analyseSanMoves(chess.history(), 10, {
        skipCache: true,
      });
      expect(result.moves.length).toBe(7);
      // Engine-stable invariants (verified against Stockfish 17.1; absolute
      // accuracy thresholds are engine-version-dependent — e.g. 2.Qh5 rates
      // ~60cp as a real error in 17.1, dropping white's accuracy to ~39).
      // The mating side must outscore the side that walks into mate. Accuracy
      // is now the mean of per-move scores, so one blunder among three black
      // moves lands in the sixties rather than collapsing the game; the
      // relative gap is the engine-stable invariant, not an absolute bound.
      expect(result.accuracyWhite).toBeGreaterThan(result.accuracyBlack);
      expect(result.accuracyWhite - result.accuracyBlack).toBeGreaterThan(20);
      // 3...Nf6?? allows Qxf7#: blunder, then the mate is the best move.
      expect(result.moves[5].classification).toBe('BLUNDER');
      expect(result.moves[6].classification).toBe('BEST');
      // Final position is mate for white (clamped to ±20 pawns).
      expect(result.moves[6].evalAfter).toBe(20);
    }, 120_000);
  },
);
