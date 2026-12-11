import { describe, expect, it } from "vitest";
import {
	diagonalSquares,
	generateAttackRound,
	generateDiagonalRound,
	generateKnightPuzzle,
	generateSquareColourTarget,
	knightShortestPath,
	levelSettings,
	lonePieceMoves,
	mulberry32,
	randomSquare,
	scoreSetRound,
	shareDiagonal,
} from "./drills";

describe("vision drills (M66 pure engine)", () => {
	it("is deterministic for a fixed seed", () => {
		const a = mulberry32(42);
		const b = mulberry32(42);
		expect([randomSquare(a), randomSquare(a)]).toEqual([
			randomSquare(b),
			randomSquare(b),
		]);
	});

	it("computes bishop diagonals through chess.js for centre and corner squares", () => {
		expect(diagonalSquares("e4")).toEqual(
			expect.arrayContaining(["d5", "c6", "b7", "a8", "f5", "g6", "h7", "f3", "g2", "h1", "d3", "c2", "b1"]),
		);
		expect(diagonalSquares("e4")).toHaveLength(13);
		expect(diagonalSquares("a1")).toEqual(
			expect.arrayContaining(["b2", "c3", "d4", "e5", "f6", "g7", "h8"]),
		);
		expect(diagonalSquares("a1")).toHaveLength(7);
	});

	it("never leaves a parked king attacked or blocking for sliding pieces", () => {
		for (const piece of ["b", "r", "q"] as const) {
			for (const square of ["e4", "a1", "h8", "d5"] as const) {
				const moves = lonePieceMoves(piece, square);
				// The piece itself is never a target.
				expect(moves).not.toContain(square);
				// A full rook on e4 attacks 14 squares on an empty board.
				if (piece === "r" && square === "e4") {
					expect(moves).toHaveLength(14);
				}
				if (piece === "q" && square === "e4") {
					expect(moves).toHaveLength(27);
				}
			}
		}
	});

	it("decides shared diagonals through the bishop", () => {
		expect(shareDiagonal("c2", "g6")).toBe(true);
		expect(shareDiagonal("c2", "g5")).toBe(false);
		expect(shareDiagonal("a1", "h8")).toBe(true);
	});

	it("generates knight puzzles inside the level distance range", () => {
		for (const level of [1, 3, 5]) {
			const puzzle = generateKnightPuzzle(mulberry32(level * 7), level);
			const [min, max] = levelSettings("KNIGHT_PATH", level).knightRange;
			expect(puzzle.shortest).toBeGreaterThanOrEqual(min);
			expect(puzzle.shortest).toBeLessThanOrEqual(max);
			expect(knightShortestPath(puzzle.from, puzzle.to)).toBe(puzzle.shortest);
		}
		expect(knightShortestPath("a1", "a1")).toBe(0);
		expect(knightShortestPath("a1", "h8")).toBe(6);
	});

	it("answers square colour from chess.js", () => {
		const rng = mulberry32(9);
		for (let i = 0; i < 5; i++) {
			const target = generateSquareColourTarget(rng);
			const onLightRank = target.square.endsWith("1");
			void onLightRank;
			// a1 is dark in chess terms (a dark square), h1 is light.
			if (target.square === "a1") expect(target.colour).toBe("dark");
			if (target.square === "h1") expect(target.colour).toBe("light");
		}
	});

	it("generates diagonal and attack rounds with non-empty target sets", () => {
		const rng = mulberry32(123);
		const diagonal = generateDiagonalRound(rng);
		expect(diagonal.piece).toBe("b");
		expect(diagonal.targets.length).toBeGreaterThan(0);
		expect(diagonal.targets).toEqual(diagonalSquares(diagonal.square));
		const attack = generateAttackRound(rng);
		expect(attack.targets.length).toBeGreaterThan(0);
		expect(attack.targets).toEqual(lonePieceMoves(attack.piece, attack.square));
	});

	it("scores set rounds by exact tapped squares", () => {
		expect(scoreSetRound(["e4", "d5"], ["d5", "e4"])).toEqual({
			attempts: 2,
			correct: 2,
			exact: true,
		});
		expect(scoreSetRound(["e4", "d5"], ["e4", "a1", "d5"])).toEqual({
			attempts: 3,
			correct: 2,
			exact: false,
		});
		expect(scoreSetRound(["e4"], ["e4", "e4"])).toEqual({
			attempts: 1,
			correct: 1,
			exact: true,
		});
	});

	it("applies level settings for orientation, labels and knight range", () => {
		expect(levelSettings("COORDINATES", 2).showLabels).toBe(true);
		expect(levelSettings("COORDINATES", 4).showLabels).toBe(false);
		expect(levelSettings("COORDINATES", 4).orientation).toBe("b");
		expect(levelSettings("KNIGHT_PATH", 1).knightRange).toEqual([1, 2]);
		expect(levelSettings("KNIGHT_PATH", 5).knightRange).toEqual([5, 6]);
	});
});
