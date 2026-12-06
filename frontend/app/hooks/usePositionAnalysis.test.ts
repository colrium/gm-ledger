import { describe, expect, it } from "vitest";
import { previousPositionBestMove } from "./usePositionAnalysis";
import type { AnalysisEval } from "@/app/store/analysisStore";

const evalAt = (ply: number, bestMove?: string): AnalysisEval => ({
	ply,
	fen: "",
	evalPawns: 0,
	...(bestMove ? { bestMove } : {}),
});

describe("previousPositionBestMove", () => {
	it("takes the arrow from the position the move was played from", () => {
		const evals = { 0: evalAt(0, "e2e4"), 1: evalAt(1, "e7e5") };

		// At ply 1 (after e4) the alternative is White's e4, not Black's reply.
		expect(previousPositionBestMove(evals, 1)).toBe("e2e4");
		expect(previousPositionBestMove(evals, 2)).toBe("e7e5");
	});

	it("keeps the start position's suggestion before any move", () => {
		expect(previousPositionBestMove({ 0: evalAt(0, "d2d4") }, 0)).toBe(
			"d2d4",
		);
		expect(previousPositionBestMove({}, 0)).toBeNull();
	});
});
