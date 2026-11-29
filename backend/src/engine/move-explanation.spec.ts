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
		expect(text).toContain('+0.25');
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

		expect(text).toContain('Nxe5 captures the pawn');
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
		expect(text).toContain("engine's choice was d4");
		expect(text).toContain('Qh4#');
		expect(text).toContain('delivers checkmate');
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

		expect(text).toContain('The position stays winning');
	});
});
