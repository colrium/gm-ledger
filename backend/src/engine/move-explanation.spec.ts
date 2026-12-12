import { Chess } from 'chess.js';
import { explainMove } from './move-explanation';

function position(...sans: string[]): string {
	const chess = new Chess();
	for (const san of sans) chess.move(san);
	return chess.fen();
}

describe('explainMove', () => {
	it('describes the engine top move using the measured evaluation', () => {
		const before = position();
		const after = position('e4');

		const text = explainMove({
			fenBefore: before,
			fenAfter: after,
			san: 'e4',
			playedUci: 'e2e4',
			bestMove: 'e2e4',
			bestReply: 'e7e5',
			evalBefore: 0.2,
			evalAfter: 0.25,
			centipawnLoss: 0,
			classification: 'BEST',
		});

		expect(text).toContain("engine's top choice");
		expect(text).toContain('+25 centipawns');
	});

	it('names a capture the engine preferred', () => {
		const before = position('e4', 'e5', 'Nf3', 'Nc6');
		const after = position('e4', 'e5', 'Nf3', 'Nc6', 'Nxe5');

		const text = explainMove({
			fenBefore: before,
			fenAfter: after,
			san: 'Nxe5',
			playedUci: 'f3e5',
			bestMove: 'f3e5',
			bestReply: 'c6e5',
			evalBefore: 0.3,
			evalAfter: 0.4,
			centipawnLoss: 0,
			classification: 'BEST',
		});

		expect(text).toContain('captures the pawn');
	});

	it('explains a blunder with the best move and the punishment', () => {
		const before = position('f3', 'e5');
		const after = position('f3', 'e5', 'g4');

		const text = explainMove({
			fenBefore: before,
			fenAfter: after,
			san: 'g4',
			playedUci: 'g2g4',
			bestMove: 'd2d4',
			bestReply: 'd8h4',
			evalBefore: 0.2,
			evalAfter: -20,
			centipawnLoss: 2020,
			classification: 'BLUNDER',
			mateAfter: 1,
		});

		expect(text).toContain('Blunder');
		expect(text).toContain('engine preferred d4');
		expect(text).toContain('loses 2,020 centipawns');
		expect(text).toContain('Qh4#');
		expect(text).toContain('is checkmate');
	});

	it('explains a brilliant sacrifice with the material and the runner-up', () => {
		const before = position('e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5');
		const after = position(
			'e4',
			'e5',
			'Nf3',
			'Nc6',
			'Bc4',
			'Bc5',
			'Bxf7+',
		);

		const text = explainMove({
			fenBefore: before,
			fenAfter: after,
			san: 'Bxf7+',
			playedUci: 'c4f7',
			bestMove: 'c4f7',
			bestReply: 'e8f7',
			evalBefore: 0.5,
			evalAfter: 0.8,
			centipawnLoss: 0,
			classification: 'BRILLIANT',
			secondBest: 'd2d4',
			secondCostCp: 180,
			materialGiven: 2,
		});

		expect(text).toContain('Brilliant move');
		expect(text).toContain('gives up 2 points of material');
		expect(text).toContain('d4');
		expect(text).toContain('180 centipawns worse');
	});

	it('says why the only move was great', () => {
		const before = position();
		const after = position('e4');

		const text = explainMove({
			fenBefore: before,
			fenAfter: after,
			san: 'e4',
			playedUci: 'e2e4',
			bestMove: 'e2e4',
			evalBefore: 0.2,
			evalAfter: 0.2,
			centipawnLoss: 0,
			classification: 'GREAT',
			secondBest: 'd2d4',
			secondCostCp: 120,
		});

		expect(text).toContain('Great move');
		expect(text).toContain('d4');
		expect(text).toContain('120 centipawns worse');
	});

	it('keeps the wording honest when the position was already decided', () => {
		const before = position('e4');
		const after = position('e4', 'a6');

		const text = explainMove({
			fenBefore: before,
			fenAfter: after,
			san: 'a6',
			playedUci: 'a7a6',
			bestMove: 'e7e5',
			bestReply: 'd2d4',
			// White-centric scores; Black is the mover, so −9/−6 is winning for
			// Black both before and after the quiet move.
			evalBefore: -9,
			evalAfter: -6,
			centipawnLoss: 300,
			classification: 'INACCURACY',
		});

		expect(text).toContain('already decided');
		expect(text).toContain('stays winning');
		expect(text).toContain('loses 300 centipawns');
	});
});
