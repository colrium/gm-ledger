import { beforeEach, describe, expect, it } from "vitest";
import { fenAtPly, useAnalysisStore } from "./analysisStore";
import { evalRecordFromAnalysis } from "@/app/lib/evalMath";
import { STARTING_FEN } from "@/app/core/types";

describe("analysisStore", () => {
	beforeEach(() => {
		useAnalysisStore.getState().loadMoves([]);
	});

	it("replays FENs correctly via fenAtPly", () => {
		const moves = ["e4", "e5", "Nf3"];
		expect(fenAtPly(moves, 0)).toBe(STARTING_FEN);
		expect(fenAtPly(moves, 1)).toContain("4P3");
		expect(fenAtPly(moves, 3)).toContain("5N2");
	});

	it("loads moves and resets state", () => {
		useAnalysisStore.getState().loadMoves(["e4", "e5"]);
		const state = useAnalysisStore.getState();
		expect(state.moves).toEqual(["e4", "e5"]);
		expect(state.currentPly).toBe(0);
		expect(state.fenAtPly).toBe(STARTING_FEN);
	});

	it("navigates between plies with clamping", () => {
		useAnalysisStore.getState().loadMoves(["e4", "e5"]);
		const s = useAnalysisStore.getState();

		s.next();
		expect(useAnalysisStore.getState().currentPly).toBe(1);
		expect(useAnalysisStore.getState().fenAtPly).toContain("4P3");

		s.next();
		expect(useAnalysisStore.getState().currentPly).toBe(2);

		s.next(); // clamps at end
		expect(useAnalysisStore.getState().currentPly).toBe(2);

		s.prev();
		expect(useAnalysisStore.getState().currentPly).toBe(1);

		s.first();
		expect(useAnalysisStore.getState().currentPly).toBe(0);

		s.last();
		expect(useAnalysisStore.getState().currentPly).toBe(2);

		s.prev();
		s.prev();
		s.prev(); // clamps at 0
		expect(useAnalysisStore.getState().currentPly).toBe(0);
	});

	it("caches evals per ply", () => {
		useAnalysisStore.getState().loadMoves(["e4", "e5"]);
		useAnalysisStore
			.getState()
			.setEval(1, { fen: STARTING_FEN, evalPawns: 0.3 });
		expect(useAnalysisStore.getState().evals[1]?.evalPawns).toBeCloseTo(0.3);
	});

	it("maps stored analysis rows onto ply evals", () => {
		const moves = ["e4", "e5"];
		const evals = evalRecordFromAnalysis(moves, [
			{
				ply: 0,
				san: "e4",
				bestMove: "e2e4",
				playedUci: "e2e4",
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
				fenBefore: fenAtPly(moves, 1),
				evalBefore: 0.2,
				evalAfter: 0.25,
				centipawnLoss: 0,
				classification: "BEST",
			},
		]);

		expect(evals[0]?.evalPawns).toBeCloseTo(0.3);
		expect(evals[0]?.bestMove).toBe("e2e4");
		expect(evals[1]?.evalPawns).toBeCloseTo(0.2);
		expect(evals[1]?.bestMove).toBe("e7e5");
		expect(evals[2]?.evalPawns).toBeCloseTo(0.25);
		expect(evals[2]?.fen).toBe(fenAtPly(moves, 2));
	});

	it("merges stored evals and clears them when new moves load", () => {
		const store = useAnalysisStore.getState();
		store.loadMoves(["e4"]);
		store.setEval(0, { fen: STARTING_FEN, evalPawns: 0.1 });
		store.mergeEvals({
			1: { ply: 1, fen: fenAtPly(["e4"], 1), evalPawns: 0.4 },
		});
		expect(useAnalysisStore.getState().evals[1]?.evalPawns).toBeCloseTo(0.4);
		expect(useAnalysisStore.getState().evals[0]?.evalPawns).toBeCloseTo(0.1);

		store.loadMoves(["d4"]);
		const state = useAnalysisStore.getState();
		expect(state.evals).toEqual({});
		expect(state.sourceGameId).toBeNull();
		expect(state.analysis).toBeNull();
	});

	it("flips orientation", () => {
		expect(useAnalysisStore.getState().orientation).toBe("w");
		useAnalysisStore.getState().flipOrientation();
		expect(useAnalysisStore.getState().orientation).toBe("b");
	});
});
