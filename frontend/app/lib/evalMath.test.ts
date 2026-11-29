import { describe, expect, it } from "vitest";
import { evalRecordFromAnalysis, plyLoss } from "./evalMath";
import { STARTING_FEN } from "@/app/core/types";
import type { StoredMoveAnalysis } from "./analysisApi";

const ROWS: StoredMoveAnalysis[] = [
	{
		ply: 0,
		san: "e4",
		bestMove: "e2e4",
		playedUci: "e2e4",
		pv: "e2e4 e7e5 g1f3",
		fenBefore: STARTING_FEN,
		evalBefore: 0.3,
		evalAfter: 0.2,
		centipawnLoss: 10,
		classification: "GOOD",
	},
	{
		ply: 1,
		san: "e5",
		bestMove: "e7e5",
		playedUci: "e7e5",
		fenBefore: "after-e4",
		evalBefore: 0.2,
		evalAfter: 0.25,
		centipawnLoss: 5,
		classification: "BEST",
	},
];

describe("evalRecordFromAnalysis", () => {
	it("reproduces each stored centipawn loss from the hydrated evals", () => {
		const evals = evalRecordFromAnalysis(["e4", "e5"], ROWS);
		expect(plyLoss(evals, 1)).toBe(10); // white's e4
		expect(plyLoss(evals, 2)).toBe(5); // black's e5
	});

	it("puts each ply's engine suggestion on the position it was measured in", () => {
		const evals = evalRecordFromAnalysis(["e4", "e5"], ROWS);
		// evals[ply] is the position *after* `ply` moves, so the arrow at ply 1
		// (after e4) is Black's suggestion from row 1, not White's from row 0.
		expect(evals[0]?.bestMove).toBe("e2e4");
		expect(evals[1]?.bestMove).toBe("e7e5");
	});

	it("carries each ply's engine line onto the same position", () => {
		const evals = evalRecordFromAnalysis(["e4", "e5"], ROWS);
		expect(evals[0]?.pv).toBe("e2e4 e7e5 g1f3");
		expect(evals[1]?.pv).toBeUndefined();
	});
});
