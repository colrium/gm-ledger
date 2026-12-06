import {
	classifyLoss,
	type Severity,
} from "@/app/lib/severity";
import type { StoredMoveAnalysis } from "@/app/lib/analysisApi";
import { fenAtPly, type AnalysisEval } from "@/app/store/analysisStore";

/**
 * Centipawns lost by the side that made the move at `ply` (1-based).
 *
 * Evaluations are stored white-centric, so a white move is a loss when the
 * number falls and a black move is a loss when it rises. Returns null while
 * either end of the move is still missing, because a half-measured loss is a
 * made-up number.
 */
export function plyLoss(
	evals: Record<number, AnalysisEval>,
	ply: number,
): number | null {
	if (ply < 1) return null;
	const before = evals[ply - 1];
	const after = evals[ply];
	if (!before || !after) return null;

	const delta = after.evalPawns - before.evalPawns;
	const loss = ply % 2 === 1 ? -delta : delta;
	return Math.max(0, Math.round(loss * 100));
}

/**
 * Stored per-move rows → the workspace's eval map.
 *
 * `MoveAnalysis.bestMove` holds the engine's best move in `fenBefore`, which is
 * what `evals[ply].bestMove` (the arrow drawn at that ply) expects; `pv` is the
 * engine line from the same position; `evalBefore` and `evalAfter` are already
 * white-centric pawns, exactly like the live engine route. This is what lets
 * the graph, the severity dots and the review panel read from stored analysis
 * instead of re-querying the engine per click.
 */
export function evalRecordFromAnalysis(
	moves: string[],
	rows: StoredMoveAnalysis[],
): Record<number, AnalysisEval> {
	const out: Record<number, AnalysisEval> = {};
	for (const row of rows) {
		// The position before this row's move is the one the previous row
		// produced, so merge instead of replacing its verdict and note.
		out[row.ply] = {
			...(out[row.ply] ?? {}),
			ply: row.ply,
			fen: row.fenBefore,
			evalPawns: row.evalBefore,
			...(row.bestMove ? { bestMove: row.bestMove } : {}),
			...(row.pv ? { pv: row.pv } : {}),
		};
		// The verdict and the note belong to the position the move produced,
		// which is what the workspace shows once the move is on screen. Keeping
		// them on the before index labelled every verdict one move ahead.
		out[row.ply + 1] = {
			...(out[row.ply + 1] ?? {}),
			ply: row.ply + 1,
			fen: fenAtPly(moves, row.ply + 1),
			evalPawns: row.evalAfter,
			...(row.classification ? { classification: row.classification } : {}),
			...(row.explanation ? { explanation: row.explanation } : {}),
		};
	}
	return out;
}

/** Severity per ply, keyed by ply index, for the move list and the graph. */
export function plySeverities(
	evals: Record<number, AnalysisEval>,
	plyCount: number,
): Record<number, Severity> {
	const out: Record<number, Severity> = {};
	for (let ply = 1; ply <= plyCount; ply++) {
		const loss = plyLoss(evals, ply);
		if (loss !== null) out[ply] = classifyLoss(loss);
	}
	return out;
}
