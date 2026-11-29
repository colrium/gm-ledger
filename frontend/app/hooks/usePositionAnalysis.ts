"use client";

import { useEffect } from "react";
import { evaluateFen } from "@/app/lib/analysisApi";
import { fenAtPly, useAnalysisStore } from "@/app/store/analysisStore";

/**
 * Analyzes positions around the current ply:
 * - eval *before* the current move (ply-1 relative) and *after* it,
 * - converts side-to-move scores to white-centric pawns,
 * - caches results in the analysis store.
 * Silently no-ops when the backend is unavailable.
 */
export function usePositionAnalysis() {
	const { moves, currentPly, evals, setEval, analyzing, setAnalyzing } =
		useAnalysisStore();

	useEffect(() => {
		if (moves.length === 0) return;

		let cancelled = false;

		const toWhitePawns = (
			result: { cp?: number; mate?: number },
			fen: string,
		): number => {
			const turn = fen.split(" ")[1] === "w" ? 1 : -1;
			if (result.mate !== undefined) return turn * 20;
			return (turn * (result.cp ?? 0)) / 100;
		};

		const analyze = async () => {
			const needed: number[] = [];
			// Eval after currentPly moves (position shown now).
			if (evals[currentPly] === undefined) needed.push(currentPly);
			// Eval before currentPly moves (for loss calc of the displayed move).
			const prevPly = currentPly - 1;
			if (prevPly >= 0 && evals[prevPly] === undefined)
				needed.push(prevPly);
			if (needed.length === 0) return;

			setAnalyzing(true);
			for (const ply of needed) {
				const fen = fenAtPly(moves, ply);
				const result = await evaluateFen(fen, 16);
				if (cancelled) return;
				if (result) {
					setEval(ply, {
						fen,
						evalPawns: toWhitePawns(result, fen),
						// The engine's suggestion for the side to move HERE -
						// i.e. the best move in the position BEFORE the move
						// at this ply. Required by the best-move arrow.
						bestMove: result.bestMove,
						...(result.pv ? { pv: result.pv.join(" ") } : {}),
						mate: result.mate,
					});
				}
			}
			if (!cancelled) setAnalyzing(false);
		};

		analyze();
		return () => {
			cancelled = true;
		};
	}, [moves, currentPly, evals, setEval, setAnalyzing]);

	const currentEval = evals[currentPly];
	const prevEval = currentPly > 0 ? evals[currentPly - 1] : undefined;

	/**
	 * Best move in the position actually on the board. It must come from the
	 * eval at `currentPly`, not from the position before the move just played:
	 * that older suggestion may start on a square the piece has already left,
	 * and an arrow that is illegal in the shown position is a lie about it.
	 */
	const bestMoveForCurrent = currentEval?.bestMove ?? null;
	const evalBefore = prevEval?.evalPawns ?? 0;
	const evalAfter = currentEval?.evalPawns ?? evalBefore;
	// Evaluations are stored in pawns; the loss is reported in centipawns, the
	// unit every severity threshold and every "−N cp" label in the UI is written
	// in. Converting here keeps the graph and the panel on one number.
	const lossForCurrentMove = Math.max(
		0,
		(evalBefore - evalAfter) *
			(moves.length && currentPly % 2 === 1 ? 1 : -1),
	);

	return {
		evalAfter,
		evalBefore,
		bestMoveForCurrent,
		lossForCurrentMove: Math.round(lossForCurrentMove * 100),
		analyzing,
	};
}
