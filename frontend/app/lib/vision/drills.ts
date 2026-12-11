/**
 * Vision lab v2 drill generators and scoring (frontend M66). Pure functions
 * with a seeded RNG so tests are deterministic. Every legality and attack
 * fact comes from chess.js: a lone piece on an otherwise empty board and
 * `moves({ square })`, the same pattern the knight drill already used.
 */
import { Chess, type PieceSymbol, type Square } from "chess.js";

export const VISION_DRILLS = [
	"COORDINATES",
	"KNIGHT_PATH",
	"SQUARE_COLOR",
	"DIAGONALS",
	"ATTACK_MAP",
	"BLINDFOLD",
] as const;
export type VisionDrill = (typeof VISION_DRILLS)[number];
export type VisionMode = "TIMED" | "UNTIMED" | "ENDLESS";

export const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;
export const RANKS = [8, 7, 6, 5, 4, 3, 2, 1] as const;
export const ALL_SQUARES: Square[] = RANKS.flatMap((rank) =>
	FILES.map((file) => `${file}${rank}` as Square),
);

/** Small deterministic PRNG so generator tests can pin a seed. */
export function mulberry32(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let value = state;
		value = Math.imul(value ^ (value >>> 15), value | 1);
		value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
		return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
	};
}

export function randomSquare(rng: () => number): Square {
	return ALL_SQUARES[Math.floor(rng() * ALL_SQUARES.length)]!;
}

export interface DrillLevelSettings {
	level: number;
	/** Board orientation the drill is shown in. */
	orientation: "w" | "b";
	/** Whether file and rank labels are drawn on the drill board. */
	showLabels: boolean;
	/** Shortest-path range for knight puzzles at this level. */
	knightRange: [number, number];
	/** Targets in one untimed rapid run. */
	rapidTargets: number;
}

const KNIGHT_RANGES: Record<number, [number, number]> = {
	1: [1, 2],
	2: [2, 3],
	3: [3, 4],
	4: [4, 5],
	5: [5, 6],
};

export function levelSettings(drill: VisionDrill, level: number): DrillLevelSettings {
	const clamped = Math.min(5, Math.max(1, Math.round(level)));
	return {
		level: clamped,
		orientation: clamped >= 4 ? "b" : "w",
		showLabels: clamped <= 2,
		knightRange: KNIGHT_RANGES[clamped]!,
		rapidTargets: 20,
	};
}

const CORNERS: Square[] = ["a1", "h1", "a8", "h8"];

/**
 * Legal moves of a lone piece on an otherwise empty board. The kings are
 * parked on corner squares chosen so neither king can be attacked by the
 * piece and no ray is blocked: every ordered corner pair is tried, pairs
 * whose kings appear in the move list are rejected, and the pair leaving
 * the most moves wins. Knights never slide, so their kings only need to
 * stay out of the jump list.
 */
export function lonePieceMoves(piece: PieceSymbol, square: Square): Square[] {
	if (piece === "k") return [];
	if (piece === "n") {
		const chess = new Chess("7k/8/8/8/8/8/8/K7 w - - 0 1");
		chess.remove("a1");
		chess.remove("h8");
		chess.remove(square);
		chess.put({ type: "n", color: "w" }, square);
		return (chess.moves({ square, verbose: true }) as Array<{ to: Square }>).map(
			(move) => move.to,
		);
	}
	let best: Square[] = [];
	for (const whiteKing of CORNERS) {
		if (whiteKing === square) continue;
		for (const blackKing of CORNERS) {
			if (blackKing === square || blackKing === whiteKing) continue;
			const chess = new Chess("7k/8/8/8/8/8/8/K7 w - - 0 1");
			chess.remove("a1");
			chess.remove("h8");
			if (chess.get(whiteKing)) chess.remove(whiteKing);
			if (chess.get(blackKing)) chess.remove(blackKing);
			chess.remove(square);
			chess.put({ type: piece, color: "w" }, square);
			chess.put({ type: "k", color: "w" }, whiteKing);
			chess.put({ type: "k", color: "b" }, blackKing);
			const moves = (
				chess.moves({ square, verbose: true }) as Array<{ to: Square }>
			).map((move) => move.to);
			if (moves.includes(whiteKing) || moves.includes(blackKing)) continue;
			if (moves.length > best.length) best = moves;
		}
	}
	return best.sort();
}

/** Bishop moves from a square: every square on its two diagonals. */
export function diagonalSquares(square: Square): Square[] {
	return lonePieceMoves("b", square);
}

/** Whether two squares share a diagonal, through a lone bishop. */
export function shareDiagonal(a: Square, b: Square): boolean {
	if (a === b) return true;
	return diagonalSquares(a).includes(b);
}

let knightGraph: Record<Square, Square[]> | null = null;

export function knightMovesFrom(square: Square): Square[] {
	if (!knightGraph) {
		knightGraph = Object.fromEntries(
			ALL_SQUARES.map((sq) => [sq, lonePieceMoves("n", sq)]),
		) as Record<Square, Square[]>;
	}
	return knightGraph[square];
}

/** Breadth-first fewest knight jumps, or null when unreachable. */
export function knightShortestPath(from: Square, to: Square): number | null {
	if (from === to) return 0;
	const queue: Array<{ square: Square; depth: number }> = [
		{ square: from, depth: 0 },
	];
	const seen = new Set<Square>([from]);
	while (queue.length > 0) {
		const row = queue.shift()!;
		for (const next of knightMovesFrom(row.square)) {
			if (next === to) return row.depth + 1;
			if (!seen.has(next)) {
				seen.add(next);
				queue.push({ square: next, depth: row.depth + 1 });
			}
		}
	}
	return null;
}

export interface KnightPuzzle {
	from: Square;
	to: Square;
	shortest: number;
}

/** A knight puzzle whose shortest path sits inside the level range. */
export function generateKnightPuzzle(
	rng: () => number,
	level: number,
): KnightPuzzle {
	const [min, max] = levelSettings("KNIGHT_PATH", level).knightRange;
	for (let attempt = 0; attempt < 200; attempt++) {
		const from = randomSquare(rng);
		const to = randomSquare(rng);
		if (from === to) continue;
		const shortest = knightShortestPath(from, to);
		if (shortest !== null && shortest >= min && shortest <= max) {
			return { from, to, shortest };
		}
	}
	return { from: "a1", to: "b3", shortest: 1 };
}

export interface SquareColourTarget {
	square: Square;
	colour: "light" | "dark";
}

/** One square-colour prompt. The answer comes from chess.js squareColor. */
export function generateSquareColourTarget(rng: () => number): SquareColourTarget {
	const square = randomSquare(rng);
	const chess = new Chess();
	const colour =
		chess.squareColor(square) ??
		((FILES.indexOf(square[0] as (typeof FILES)[number]) +
			Number(square[1])) %
			2 ===
		0
			? "light"
			: "dark");
	return { square, colour };
}

export interface SetRound {
	/** The piece shown for this round. */
	piece: PieceSymbol;
	/** The square the piece stands on. */
	square: Square;
	/** Every square the player must tap. */
	targets: Square[];
}

const ATTACK_PIECES: PieceSymbol[] = ["r", "b", "n", "q"];

/** One diagonals round: tap every square on the bishop's diagonals. */
export function generateDiagonalRound(rng: () => number): SetRound {
	const square = randomSquare(rng);
	return { piece: "b", square, targets: diagonalSquares(square) };
}

/** One attack-map round: tap every square the shown piece attacks. */
export function generateAttackRound(rng: () => number): SetRound {
	const piece = ATTACK_PIECES[Math.floor(rng() * ATTACK_PIECES.length)]!;
	const square = randomSquare(rng);
	return { piece, square, targets: lonePieceMoves(piece, square) };
}

export interface SetScore {
	attempts: number;
	correct: number;
	exact: boolean;
}

/** Score one set round by tapped squares, duplicates counted once. */
export function scoreSetRound(
	targets: readonly Square[],
	tapped: readonly Square[],
): SetScore {
	const unique = [...new Set(tapped)];
	const targetSet = new Set(targets);
	const correct = unique.filter((square) => targetSet.has(square)).length;
	return {
		attempts: unique.length,
		correct,
		exact: correct === targets.length && unique.length === targets.length,
	};
}
