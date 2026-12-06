import { beforeEach, describe, expect, it } from "vitest";
import { applyStoredAnalysis } from "./applyStoredAnalysis";
import type { StoredAnalysis } from "./analysisApi";
import { useAnalysisStore } from "@/app/store/analysisStore";
import { STARTING_FEN } from "@/app/core/types";

const ROW = {
	ply: 0,
	san: "e4",
	bestMove: "e2e4",
	playedUci: "e2e4",
	fenBefore: STARTING_FEN,
	evalBefore: 0.3,
	evalAfter: 0.2,
	centipawnLoss: 10,
	classification: "GOOD",
};

function stored(overrides: Partial<StoredAnalysis> = {}): StoredAnalysis {
	return {
		id: "an_1",
		gameId: "game_1",
		status: "COMPLETED",
		depth: 16,
		accuracyWhite: 90,
		accuracyBlack: 88,
		blunderCount: 1,
		mistakeCount: 2,
		inaccuracyCount: 3,
		completedAt: "2026-11-28T00:00:00.000Z",
		moves: [ROW],
		...overrides,
	};
}

describe("applyStoredAnalysis", () => {
	beforeEach(() => {
		useAnalysisStore.getState().loadMoves(["e4"]);
	});

	it("hydrates evals from a completed run", () => {
		applyStoredAnalysis(stored());
		const state = useAnalysisStore.getState();
		expect(state.analysis?.status).toBe("COMPLETED");
		expect(state.evals[0]?.evalPawns).toBeCloseTo(0.3);
		expect(state.evals[1]?.evalPawns).toBeCloseTo(0.2);
	});

	it("keeps a failed run's leftover rows out of the eval graph", () => {
		// Hydrate a completed run first: a re-run that fails must not leave
		// those numbers and dots on screen under a failed panel.
		applyStoredAnalysis(stored());
		expect(useAnalysisStore.getState().evals[1]?.evalPawns).toBeCloseTo(0.2);

		applyStoredAnalysis(stored({ status: "FAILED" }));
		const state = useAnalysisStore.getState();
		expect(state.analysis?.status).toBe("FAILED");
		expect(state.evals).toEqual({});
	});

	it("keeps an in-progress run out of the eval graph", () => {
		applyStoredAnalysis(stored());
		applyStoredAnalysis(stored({ status: "RUNNING", completedAt: null }));
		const state = useAnalysisStore.getState();
		expect(state.analysis?.status).toBe("RUNNING");
		expect(state.evals).toEqual({});
	});
});
