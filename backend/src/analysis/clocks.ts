import { Chess } from 'chess.js';

/**
 * chess.com writes the mover's remaining clock as a PGN comment after the
 * move: `1. e4 {[%clk 0:09:58]}`. Lichess imports are rebuilt without them,
 * so a missing clock is normal and is stored as null.
 */
const CLOCK_PATTERN = /\[%clk\s+(\d+):(\d{2}):(\d{2}(?:\.\d+)?)\]/;

/** Parse one `[%clk h:mm:ss]` comment into milliseconds; null when absent. */
export function parseClockComment(comment?: string | null): number | null {
	if (!comment) return null;
	const match = CLOCK_PATTERN.exec(comment);
	if (!match) return null;
	const hours = Number(match[1]);
	const minutes = Number(match[2]);
	const seconds = Number(match[3]);
	if (!Number.isFinite(hours + minutes + seconds)) return null;
	return Math.round((hours * 3600 + minutes * 60 + seconds) * 1000);
}

/**
 * Clock readings keyed by the position after each move. chess.js owns the
 * PGN parse and attaches comments to the resulting FEN, so the analysis can
 * line a reading up with the ply it belongs to without a second parser.
 */
export function clocksByFen(pgn: string): Map<string, number> {
	const clocks = new Map<string, number>();
	const chess = new Chess();
	try {
		chess.loadPgn(pgn);
	} catch {
		// A malformed PGN is rejected earlier by the analysis path; an empty
		// clock map only means the notes and clock reads are unavailable.
		return clocks;
	}
	for (const { fen, comment } of chess.getComments()) {
		const ms = parseClockComment(comment);
		if (ms !== null) clocks.set(fen, ms);
	}
	return clocks;
}
