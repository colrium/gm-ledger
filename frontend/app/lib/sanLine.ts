import { Chess } from "chess.js";

/** The two squares of the last move in a SAN line, for the board mark. */
export function lastMoveSquares(line: string[]): string[] {
	if (line.length === 0) return [];
	try {
		const chess = new Chess();
		for (let i = 0; i < line.length - 1; i++) chess.move(line[i]);
		const move = chess.move(line[line.length - 1]);
		return move ? [move.from, move.to] : [];
	} catch {
		return [];
	}
}

/** The squares of a SAN move in a position, for the expected-move hint. */
export function squaresForSan(fen: string, san: string): string[] {
	try {
		const move = new Chess(fen).move(san);
		return move ? [move.from, move.to] : [];
	} catch {
		return [];
	}
}

/** "3." for White's third move and "3..." for Black's, from a 0-based ply. */
export function plyLabel(ply: number): string {
	return `${Math.floor(ply / 2) + 1}${ply % 2 === 0 ? "." : "..."}`;
}

/** "1. e4 e5 2. Nf3" for a SAN line, with move numbers kept honest. */
export function formatLine(moves: string[]): string {
	const parts: string[] = [];
	moves.forEach((san, ply) => {
		if (ply % 2 === 0) parts.push(`${ply / 2 + 1}.`);
		parts.push(san);
	});
	return parts.join(" ");
}
