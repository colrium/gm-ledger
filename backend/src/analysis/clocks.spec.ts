import { Chess } from 'chess.js';
import { clocksByFen, parseClockComment } from './clocks';

describe('clock annotations', () => {
	it('parses hours, minutes and seconds into milliseconds', () => {
		expect(parseClockComment('[%clk 0:04:31]')).toBe(271_000);
		expect(parseClockComment('[%clk 1:00:00]')).toBe(3_600_000);
		expect(parseClockComment('[%clk 0:00:03.5]')).toBe(3_500);
	});

	it('ignores a comment without a clock and a malformed value', () => {
		expect(parseClockComment('a good move')).toBeNull();
		expect(parseClockComment(undefined)).toBeNull();
		expect(parseClockComment('[%clk 4:31]')).toBeNull();
	});

	it('keys each reading by the position after its move', () => {
		const chess = new Chess();
		chess.loadPgn(
			'1. e4 {[%clk 0:09:58]} e5 {[%clk 0:09:57]} 2. Nf3 {a plan}',
		);
		const fens = chess.history({ verbose: true }).map((move) => move.after);
		const clocks = clocksByFen(
			'1. e4 {[%clk 0:09:58]} e5 {[%clk 0:09:57]} 2. Nf3 {a plan}',
		);

		expect(clocks.get(fens[0])).toBe(598_000);
		expect(clocks.get(fens[1])).toBe(597_000);
		// The last move has a comment, but not a clock.
		expect(clocks.has(fens[2])).toBe(false);
	});

	it('returns an empty map for a PGN without annotations', () => {
		expect(clocksByFen('1. e4 e5').size).toBe(0);
	});
});
