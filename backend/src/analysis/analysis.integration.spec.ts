import { existsSync } from 'fs';
import { Chess } from 'chess.js';
import { EngineService } from '../engine/engine.service';
import { StockfishService } from '../engine/stockfish.service';

const SCHOLARS_MATE = `[Event "integration"]\n[White "a"]\n[Black "b"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0`;

function stockfishAvailable(): boolean {
  const candidates = [
    process.env.STOCKFISH_PATH ?? 'stockfish',
    '/usr/games/stockfish',
    '/usr/bin/stockfish',
  ];
  return candidates.some((c) => c.includes('/') && existsSync(c));
}

/**
 * End-to-end analysis against a real Stockfish binary.
 * Skipped in CI / environments without the binary installed.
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
      expect(result.accuracyWhite).toBeGreaterThan(50);
      expect(result.accuracyBlack).toBeLessThan(result.accuracyWhite);
    }, 120_000);
  },
);
