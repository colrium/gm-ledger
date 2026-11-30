import { existsSync } from 'fs';
import { homedir } from 'os';
import { Chess } from 'chess.js';
import { BotsService } from './bots.service';
import { BOT_CATALOG } from './bot-catalog';
import {
  StockfishService,
  type EngineEvaluation,
} from '../engine/stockfish.service';

const START_FEN =
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4_FEN =
  'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

/**
 * The binary to test against: an explicit `STOCKFISH_PATH` is a contract (a
 * missing file fails the suite instead of skipping it), otherwise fall back to
 * `npm run engine:install`'s install location and the distro packages. Jest
 * does not load `.env`, so the fallback is what makes this run locally.
 */
function resolveStockfishPath(): string | null {
  const configured = process.env.STOCKFISH_PATH;
  if (configured) {
    if (!existsSync(configured)) {
      throw new Error(
        `STOCKFISH_PATH is set to "${configured}" but no file exists there`,
      );
    }
    return configured;
  }
  const candidates = [
    `${homedir()}/.local/bin/stockfish`,
    '/usr/games/stockfish',
    '/usr/bin/stockfish',
  ];
  return candidates.find((path) => existsSync(path)) ?? null;
}

const stockfishPath = resolveStockfishPath();

/**
 * Bot play against a real Stockfish binary. Single-threaded and single-worker
 * on purpose: a fixed-depth search is then deterministic, which is what lets
 * the leak test compare scores across a play job.
 * Skipped when no binary is found; a configured-but-missing path fails instead.
 */
(stockfishPath ? describe : describe.skip)(
  'BotsService (integration, requires Stockfish)',
  () => {
    let stockfish: StockfishService;
    let bots: BotsService;

    beforeAll(async () => {
      stockfish = new StockfishService({
        engineDepth: 10,
        engineHashMb: 32,
        engineThreads: 1,
        enginePoolSize: 1,
        stockfishPath: stockfishPath!,
        port: 3001,
        corsOrigins: [],
        databaseUrl: '',
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any);
      await stockfish.onModuleInit();
      bots = new BotsService(stockfish);
    }, 60_000);

    afterAll(async () => {
      await stockfish.onModuleDestroy();
    });

    const expectLegal = (fen: string, reply: { san: string; fen: string }) => {
      const chess = new Chess(fen);
      const turn = chess.turn();
      expect(() => chess.move(reply.san)).not.toThrow();
      expect(chess.fen()).toBe(reply.fen);
      expect(chess.turn()).not.toBe(turn);
    };

    it('plays a legal move as White for every catalog bot', async () => {
      for (const bot of BOT_CATALOG) {
        const reply = await bots.nextMove({ fen: START_FEN, botId: bot.id });
        expectLegal(START_FEN, reply);
        expect(reply.uci).toMatch(/^[a-h][1-8][a-h][1-8][qrbn]?$/);
        expect(reply.rating).toBe(bot.rating);
      }
    }, 120_000);

    it('plays a legal move as Black for every catalog bot', async () => {
      for (const bot of BOT_CATALOG) {
        const reply = await bots.nextMove({ fen: AFTER_E4_FEN, botId: bot.id });
        expectLegal(AFTER_E4_FEN, reply);
      }
    }, 120_000);

    it('never leaves play-mode options on the worker after any bot', async () => {
      const analyse = (): Promise<EngineEvaluation> =>
        stockfish.evaluate({ fen: START_FEN, depth: 10 });

      // A handicapped search (Elo-limit + MultiPV) runs first, then two
      // full-strength analyses. Play jobs restore strength and clear the hash,
      // so both analyses start from the same state: equal scores mean the
      // handicap did not leak. Run it for every profile, so a new row cannot
      // quietly skip the reset.
      for (const bot of BOT_CATALOG) {
        await bots.nextMove({ fen: START_FEN, botId: bot.id });
        const before = await analyse();
        await bots.nextMove({ fen: START_FEN, botId: bot.id });
        const after = await analyse();

        expect(before.lines).toHaveLength(1);
        expect(after.lines).toHaveLength(1);
        expect(after.cp).toBe(before.cp);
        expect(after.bestMove).toBe(before.bestMove);
      }
    }, 300_000);
  },
);
