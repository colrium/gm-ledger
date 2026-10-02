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
			if (prevPly >= 0 && evals[prevPly] === undefined) needed.push(prevPly);
			if (needed.length === 0) return;

			setAnalyzing(true);
			for (const ply of needed) {
				const fen = fenAtPly(moves, ply);
				const result = await evaluateFen(fen, 16);
				if (cancelled) return;
				if (result) {
					// Extract best move in UCI from the PV of the *previous* ply
					// (the engine's suggestion for the side to move there).
					setEval(ply, {
						fen,
						evalPawns: toWhitePawns(result, fen),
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

	/** Best move for the position before the current move (from prevPly's eval). */
	const bestMoveForCurrent = prevEval?.bestMove ?? null;
	const evalBefore = prevEval?.evalPawns ?? 0;
	const evalAfter = currentEval?.evalPawns ?? evalBefore;
	const lossForCurrentMove = Math.max(
		0,
		((evalBefore - evalAfter) * (moves.length && currentPly % 2 === 1 ? 1 : -1) || 0),
	);

	return {
		evalAfter,
		evalBefore,
		bestMoveForCurrent,
		lossForCurrentMove: Math.round(lossForCurrentMove),
		analyzing,
	};
}
