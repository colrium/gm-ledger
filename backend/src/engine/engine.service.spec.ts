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
