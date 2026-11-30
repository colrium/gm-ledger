import { BadRequestException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Chess } from 'chess.js';
import { BotsService } from './bots.service';
import { BOT_CATALOG, ENGINE_ELO_RANGE } from './bot-catalog';
import { StockfishService, type EngineEvaluation } from '../engine/stockfish.service';

const START_FEN =
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4_FEN =
  'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
/** Fool's mate: White is checkmated, so there is no move to play. */
const CHECKMATED_FEN =
  'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';

function evaluation(overrides: Partial<EngineEvaluation> = {}): EngineEvaluation {
  return {
    depth: 6,
    cp: 20,
    bestMove: 'e2e4',
    lines: [
      { multipv: 1, cp: 20, move: 'e2e4', pv: ['e2e4'] },
      { multipv: 2, cp: 45, move: 'd2d4', pv: ['d2d4'] },
      { multipv: 3, cp: -250, move: 'a2a3', pv: ['a2a3'] },
    ],
    ...overrides,
  };
}

describe('BotsService', () => {
  let service: BotsService;
  let evaluate: jest.Mock;

  beforeEach(() => {
    evaluate = jest.fn().mockResolvedValue(evaluation());
    service = new BotsService({ evaluate } as unknown as StockfishService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('catalog', () => {
    it('ships four labelled opponents, all inside the engine Elo range', () => {
      expect(BOT_CATALOG).toHaveLength(4);
      for (const bot of BOT_CATALOG) {
        expect(bot.label.length).toBeGreaterThan(0);
        expect(bot.description.length).toBeGreaterThan(0);
        expect(bot.rating).toBeGreaterThanOrEqual(ENGINE_ELO_RANGE.min);
        expect(bot.rating).toBeLessThanOrEqual(ENGINE_ELO_RANGE.max);
        expect(bot.depth).toBeGreaterThan(0);
        expect(bot.depth).toBeLessThanOrEqual(20);
        expect(bot.movetimeMs).toBeGreaterThan(0);
        expect(bot.movetimeMs).toBeLessThanOrEqual(2_000);
        expect(bot.multiPv).toBeGreaterThan(1);
        expect(bot.moveWindowCp).toBeGreaterThanOrEqual(0);
      }
      expect(BOT_CATALOG.map((b) => b.rating).sort((a, b) => a - b)).toEqual([
        1350, 1500, 1800, 2200,
      ]);
    });

    it('keeps Club Player first so the existing picker default is unchanged', () => {
      expect(BOT_CATALOG[0]!.id).toBe('club-player');
    });

    it('has unique ids and labels', () => {
      expect(new Set(BOT_CATALOG.map((b) => b.id)).size).toBe(
        BOT_CATALOG.length,
      );
      expect(new Set(BOT_CATALOG.map((b) => b.label)).size).toBe(
        BOT_CATALOG.length,
      );
    });

    it('exposes only presentation fields to the client, for every row', () => {
      expect(service.listBots()).toEqual(
        BOT_CATALOG.map((bot) => ({
          id: bot.id,
          label: bot.label,
          rating: bot.rating,
          description: bot.description,
        })),
      );
    });
  });

  describe('nextMove', () => {
    it('plays a legal move for both colours as every catalog bot', async () => {
      for (const bot of BOT_CATALOG) {
        jest.spyOn(Math, 'random').mockReturnValue(0);
        for (const fen of [START_FEN, AFTER_E4_FEN]) {
          evaluate.mockResolvedValue(
            fen === START_FEN
              ? evaluation()
              : evaluation({
                  bestMove: 'e7e5',
                  lines: [
                    { multipv: 1, cp: -10, move: 'e7e5', pv: ['e7e5'] },
                  ],
                }),
          );
          const chess = new Chess(fen);
          const turn = chess.turn();
          const reply = await service.nextMove({ fen, botId: bot.id });
          expect(() => chess.move(reply.san)).not.toThrow();
          expect(chess.fen()).toBe(reply.fen);
          expect(chess.turn()).not.toBe(turn);
          expect(reply.rating).toBe(bot.rating);
        }
      }
    });

    it('sends each bot its own handicap, depth and MultiPV', async () => {
      for (const bot of BOT_CATALOG) {
        evaluate.mockClear();
        jest.spyOn(Math, 'random').mockReturnValue(0);
        await service.nextMove({ fen: START_FEN, botId: bot.id });
        expect(evaluate).toHaveBeenCalledWith(
          expect.objectContaining({
            multiPv: bot.multiPv,
            limitStrength: { elo: bot.rating },
          }),
        );
        const request = evaluate.mock.calls[0][0] as {
          depth: number;
          movetime: number;
        };
        expect(request.depth).toBe(bot.depth);
        expect(request.movetime).toBe(bot.movetimeMs);
      }
    });

    it('plays a move the position allows, and reports the resulting FEN', async () => {
      // The bot picks uniformly among near-best candidates; pin the pick so
      // this assertion is about legality/FEN, not about the dice.
      jest.spyOn(Math, 'random').mockReturnValue(0);
      const reply = await service.nextMove({
        fen: START_FEN,
        botId: 'club-player',
      });

      const chess = new Chess(START_FEN);
      expect(() => chess.move(reply.san)).not.toThrow();
      expect(chess.fen()).toBe(reply.fen);
      expect(reply.uci).toBe('e2e4');
      expect(reply.rating).toBe(1500);
    });

    it('answers as Black from the position after 1.e4', async () => {
      evaluate.mockResolvedValue(
        evaluation({
          bestMove: 'e7e5',
          lines: [{ multipv: 1, cp: -10, move: 'e7e5', pv: ['e7e5'] }],
        }),
      );

      const reply = await service.nextMove({
        fen: AFTER_E4_FEN,
        botId: 'club-player',
      });

      const chess = new Chess(AFTER_E4_FEN);
      expect(() => chess.move(reply.san)).not.toThrow();
      expect(chess.turn()).toBe('w');
      expect(chess.fen()).toBe(reply.fen);
    });

    it('asks the engine for a handicapped, multi-candidate search', async () => {
      await service.nextMove({ fen: START_FEN, botId: 'club-player' });

      expect(evaluate).toHaveBeenCalledWith(
        expect.objectContaining({
          fen: START_FEN,
          multiPv: 4,
          limitStrength: { elo: 1500 },
        }),
      );
    });

    it('varies between near-best candidates but never plays a poor one', async () => {
      // Within the 40cp window: e2e4 (20) and d2d4 (45); a2a3 (−250) is out.
      jest.spyOn(Math, 'random').mockReturnValue(0);
      const first = await service.nextMove({
        fen: START_FEN,
        botId: 'club-player',
      });
      jest.spyOn(Math, 'random').mockReturnValue(0.99);
      const second = await service.nextMove({
        fen: START_FEN,
        botId: 'club-player',
      });

      expect([first.uci, second.uci].sort()).toEqual(['d2d4', 'e2e4']);
    });

    it('takes a forced mate rather than a near-best quiet move', async () => {
      jest.spyOn(Math, 'random').mockReturnValue(0.99);
      // After 1.e4 e5 Qh5 is legal and mates in two.
      const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
      evaluate.mockResolvedValue(
        evaluation({
          cp: undefined,
          mate: 2,
          bestMove: 'd1h5',
          lines: [
            { multipv: 1, mate: 2, move: 'd1h5', pv: ['d1h5'] },
            { multipv: 2, cp: 300, move: 'g1f3', pv: ['g1f3'] },
          ],
        }),
      );

      const reply = await service.nextMove({ fen, botId: 'club-player' });

      expect(reply.uci).toBe('d1h5');
      expect(reply.san).toBe('Qh5');
    });

    it('refuses a position that is already over without calling the engine', async () => {
      const chess = new Chess(CHECKMATED_FEN);
      expect(chess.isGameOver()).toBe(true);

      await expect(
        service.nextMove({ fen: CHECKMATED_FEN, botId: 'club-player' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(evaluate).not.toHaveBeenCalled();
    });

    it('rejects an invalid FEN', async () => {
      await expect(
        service.nextMove({ fen: 'not-a-fen', botId: 'club-player' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(evaluate).not.toHaveBeenCalled();
    });

    it('404s an unknown bot instead of falling back to a default', async () => {
      await expect(
        service.nextMove({ fen: START_FEN, botId: 'grandmaster' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(evaluate).not.toHaveBeenCalled();
    });

    it('falls back to the engine best move when the picked line is illegal', async () => {
      evaluate.mockResolvedValue(
        evaluation({
          bestMove: 'g1f3',
          lines: [
            { multipv: 1, cp: 20, move: 'e9e4', pv: ['e9e4'] },
            { multipv: 2, cp: 30, move: 'g1f3', pv: ['g1f3'] },
          ],
        }),
      );

      const reply = await service.nextMove({
        fen: START_FEN,
        botId: 'club-player',
      });

      expect(reply.uci).toBe('g1f3');
    });

    it('fails loudly when the engine returns no usable move', async () => {
      evaluate.mockResolvedValue(
        evaluation({ cp: undefined, bestMove: undefined, lines: [] }),
      );

      await expect(
        service.nextMove({ fen: START_FEN, botId: 'club-player' }),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });
});
