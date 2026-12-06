import { EngineService } from './engine.service';
import { StockfishService } from './stockfish.service';
import { PrismaService } from '../prisma/prisma.service';

describe('EngineService (helpers, no engine required)', () => {
	let service: EngineService;

	beforeEach(() => {
		service = new EngineService(
			{} as StockfishService,
			{} as PrismaService,
		);
	});

	it('classifies centipawn losses into buckets', () => {
		expect(service.classifyMove(0, 0.5, 0.5, 'w')).toBe('BEST');
		expect(service.classifyMove(15, 0.5, 0.35, 'w')).toBe('EXCELLENT');
		expect(service.classifyMove(40, 0.5, 0.1, 'w')).toBe('GOOD');
		expect(service.classifyMove(80, 0.5, -0.3, 'w')).toBe('INACCURACY');
		expect(service.classifyMove(200, 0.5, -1.5, 'w')).toBe('MISTAKE');
		expect(service.classifyMove(500, 2, -3, 'w')).toBe('BLUNDER');
	});

	it('does not call a move a blunder when the result was already decided', () => {
		// +9.0 → +6.0: 300cp lost, but White still wins by six pawns.
		expect(service.classifyMove(300, 9, 6, 'w')).toBe('INACCURACY');
		// Same drop for Black: already lost by nine, still lost by six.
		expect(service.classifyMove(300, 9, 6, 'b')).toBe('INACCURACY');
		// Losing further in an already-lost position is not a blunder either.
		expect(service.classifyMove(400, -9, -13, 'w')).toBe('INACCURACY');
	});

	it('keeps full severity when the move changes the result', () => {
		// +9.0 → +1.0 throws the win away.
		expect(service.classifyMove(800, 9, 1, 'w')).toBe('BLUNDER');
		// A quiet position still scores normally.
		expect(service.classifyMove(120, 0.4, -0.8, 'w')).toBe('MISTAKE');
		expect(service.classifyMove(300, 0.4, -2.6, 'w')).toBe('BLUNDER');
	});

	it('promotes a sound sacrifice to brilliant, not an equal trade', () => {
		const move = { playedUci: 'c1g5', bestMove: 'c1g5' };
		// A bishop given up, but the mover is still balanced afterwards.
		expect(
			service.classifyMove(0, 0.2, -0.1, 'w', {
				...move,
				materialDelta: -3,
			}),
		).toBe('BRILLIANT');
		// An equal trade gives up nothing net.
		expect(
			service.classifyMove(0, 0.2, 0.1, 'w', {
				...move,
				materialDelta: 0,
			}),
		).toBe('BEST');
		// A sacrifice that leaves the mover clearly worse is not sound.
		expect(
			service.classifyMove(0, 0.2, -1.2, 'w', {
				...move,
				materialDelta: -3,
			}),
		).toBe('BEST');
	});

	it('marks the only move that avoids a 100cp loss as great', () => {
		const move = { playedUci: 'e2e4', bestMove: 'e2e4' };
		// The runner-up is 140cp worse for the mover.
		expect(
			service.classifyMove(0, 0.2, 0.1, 'w', {
				...move,
				second: { cp: -120 },
			}),
		).toBe('GREAT');
		// An 80cp gap is not "the only move".
		expect(
			service.classifyMove(0, 0.2, 0.1, 'w', {
				...move,
				second: { cp: -60 },
			}),
		).toBe('BEST');
		// A position already decided is not great: nothing was saved.
		expect(
			service.classifyMove(0, 9, 9, 'w', {
				...move,
				second: { cp: -500 },
			}),
		).toBe('BEST');
		// A move that is not the engine's first choice is never great.
		expect(
			service.classifyMove(0, 0.2, 0.1, 'w', {
				playedUci: 'd2d4',
				bestMove: 'e2e4',
				second: { cp: -500 },
			}),
		).toBe('BEST');
	});

	it('reuses a cached row that already has the runner-up', async () => {
		let searches = 0;
		const stockfish = {
			getWorkerCount: () => 1,
			getEngineName: () => 'test-engine',
			evaluate: async () => {
				searches++;
				return { depth: 10, cp: 0, bestMove: 'e2e4' };
			},
		};
		const prisma = {
			evalCache: {
				findUnique: async () => ({
					cp: 0,
					mate: null,
					bestMove: 'e2e4',
					pv: 'e2e4 e7e5',
					multiPv: 2,
					secondBest: 'd2d4',
					secondCp: -120,
					secondMate: null,
				}),
				upsert: async () => ({}),
			},
		};
		const service = new EngineService(
			stockfish as never,
			prisma as never,
		);

		const result = await service.analyseSanMoves(['e4'], 10);

		expect(searches).toBe(0);
		expect(result.moves[0].classification).toBe('GREAT');
	});

	it('re-searches an old one-line cache row when a runner-up is needed', async () => {
		let searches = 0;
		const stockfish = {
			getWorkerCount: () => 1,
			getEngineName: () => 'test-engine',
			evaluate: async () => {
				searches++;
				return {
					depth: 10,
					cp: 20,
					bestMove: 'e2e4',
					lines: [
						{ multipv: 1, cp: 20, move: 'e2e4' },
						{ multipv: 2, cp: -120, move: 'd2d4' },
					],
				};
			},
		};
		const upsert = jest.fn(async () => ({}));
		const prisma = {
			evalCache: {
				findUnique: async () => ({
					cp: 20,
					mate: null,
					bestMove: 'e2e4',
					pv: 'e2e4 e7e5',
					multiPv: 1,
					secondBest: null,
					secondCp: null,
					secondMate: null,
				}),
				upsert,
			},
		};
		const service = new EngineService(
			stockfish as never,
			prisma as never,
		);

		await service.analyseSanMoves(['e4'], 10);

		expect(searches).toBe(2);
		expect(upsert).toHaveBeenCalledWith(
			expect.objectContaining({
				create: expect.objectContaining({
					multiPv: 2,
					secondBest: 'd2d4',
					secondCp: -120,
				}),
			}),
		);
	});

	it('keeps a live single-position read at one line', async () => {
		const requested: number[] = [];
		const stockfish = {
			getWorkerCount: () => 1,
			getEngineName: () => 'test-engine',
			evaluate: async ({ multiPv }: { multiPv?: number }) => {
				requested.push(multiPv ?? 1);
				return {
					depth: 10,
					cp: 0,
					bestMove: 'e2e4',
					lines: [
						{ multipv: 1, cp: 0, move: 'e2e4' },
						{ multipv: 2, cp: -100, move: 'd2d4' },
					],
				};
			},
		};
		const prisma = {
			evalCache: {
				findUnique: async () => null,
				upsert: async () => ({}),
			},
		};
		const service = new EngineService(
			stockfish as never,
			prisma as never,
		);

		const result = await service.evaluateFen(
			'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
			10,
		);

		expect(requested).toEqual([1]);
		expect(result.lines).toHaveLength(1);
	});

	it('attaches the after-move clock to the move it belongs to', async () => {
		const stockfish = {
			getWorkerCount: () => 1,
			getEngineName: () => 'test-engine',
			evaluate: async () => ({ depth: 10, cp: 0, bestMove: 'e2e4' }),
		};
		const prisma = {
			evalCache: {
				findUnique: async () => null,
				upsert: async () => ({}),
			},
		};
		const service = new EngineService(
			stockfish as never,
			prisma as never,
		);
		const afterE4 =
			'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

		const result = await service.analyseSanMoves(['e4'], 10, {
			clockByFen: new Map([[afterE4, 271_000]]),
		});

		expect(result.moves[0].clockMs).toBe(271_000);
	});

	it('converts side-to-move cp to white-centric pawns', () => {
		expect(
			service.toWhiteCentiPawns(
				{ depth: 10, cp: 50 },
				'rnbqkbnr w KQkq - 0 1',
			),
		).toBeCloseTo(0.5);
		expect(
			service.toWhiteCentiPawns(
				{ depth: 10, cp: 50 },
				'rnbqkbnr b KQkq - 0 1',
			),
		).toBeCloseTo(-0.5);
	});

	it('clamps mate scores to ±20 pawns', () => {
		expect(
			service.toWhiteCentiPawns({ depth: 10, mate: 3 }, 'x w - 0 1'),
		).toBe(20);
		expect(
			service.toWhiteCentiPawns({ depth: 10, mate: -2 }, 'x b - 0 1'),
		).toBe(20);
	});

	it('maps a white-centric eval to a symmetric win percentage', () => {
		expect(service.winPercent(0)).toBe(50);
		expect(service.winPercent(1) + service.winPercent(-1)).toBeCloseTo(100);
		// ±20 pawns is the mate clamp; the logistic is clamped at ±2000cp, so it
		// is within a tenth of a point of a certain win rather than exactly 100.
		expect(service.winPercent(20)).toBeGreaterThan(99.9);
		expect(service.winPercent(-20)).toBeLessThan(0.1);
	});

	it('scores accuracy from win-probability loss, not raw centipawns', () => {
		const move = (evalBefore: number, evalAfter: number, cpl: number) => ({
			ply: 0,
			san: 'e4',
			playedUci: 'e2e4',
			bestMove: 'e2e4',
			fenBefore: '',
			evalBefore,
			evalAfter,
			centipawnLoss: cpl,
			classification: 'BEST' as const,
			explanation: 'Engine note.',
		});

		// A 5cp slip in a quiet position is near-perfect play.
		expect(
			service.computeAccuracy([move(0.3, 0.25, 5)], 'w'),
		).toBeGreaterThan(97);
		// Losing four pawns from a winning position is a real blunder, but it is
		// no longer enough to collapse a whole game to single digits.
		const blunder = service.computeAccuracy([move(1, -3, 400)], 'w');
		expect(blunder).toBeLessThan(35);
		expect(blunder).toBeGreaterThan(20);
	});

	it('searches positions in parallel and only once per repeated position', async () => {
		let active = 0;
		let maxActive = 0;
		const searched: string[] = [];
		const stockfish = {
			getWorkerCount: () => 2,
			getEngineName: () => 'test-engine',
			evaluate: async ({ fen }: { fen: string }) => {
				searched.push(fen);
				active++;
				maxActive = Math.max(maxActive, active);
				await new Promise((resolve) => setTimeout(resolve, 5));
				active--;
				return { depth: 10, cp: 0, bestMove: 'e2e4' };
			},
		};
		const prisma = {
			evalCache: {
				findUnique: async () => null,
				upsert: async () => ({}),
			},
		};
		const service = new EngineService(stockfish as never, prisma as never);

		// Knights out and back: five FENs, but the final one repeats the start.
		const result = await service.analyseSanMoves(
			['Nf3', 'Nf6', 'Ng1', 'Ng8'],
			10,
		);

		expect(result.moves).toHaveLength(4);
		expect(maxActive).toBe(2);
		expect(searched).toHaveLength(4);
		expect(new Set(searched).size).toBe(4);
	});
});
