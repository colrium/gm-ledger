"use client";

import { Chess } from "chess.js";
import {
	SAMPLE_BEST_MOVE_SAN,
	SAMPLE_DEMO_PLY,
	SAMPLE_EVAL_PAWNS,
	SAMPLE_GAME_PGN,
	SAMPLE_MOVE_NOTES,
} from "@/app/lib/sampleData";
import {
	fenAtPly,
	useAnalysisStore,
	type AnalysisEval,
} from "@/app/store/analysisStore";

/**
 * The study game's SAN moves. Parsed through chess.js like any other PGN —
 * no move is hand-written here, and the rules engine stays the only one.
 */
export function sampleMoves(): string[] {
	const chess = new Chess();
	chess.loadPgn(SAMPLE_GAME_PGN);
	return chess.history();
}

/**
 * Illustrative evaluations keyed by ply, each carrying the FEN it belongs to.
 *
 * The engine's suggested move is resolved with chess.js at the position it
 * belongs to, so an arrow can never point at an illegal square. A SAN that no
 * longer resolves is dropped rather than drawn.
 */
export function sampleEvals(): Record<number, AnalysisEval> {
	const moves = sampleMoves();
	const out: Record<number, AnalysisEval> = {};

	for (let ply = 0; ply <= moves.length; ply++) {
		const pawns = SAMPLE_EVAL_PAWNS[ply];
		if (pawns === undefined) continue;

		const suggested = SAMPLE_BEST_MOVE_SAN[ply];
		let bestMove: string | undefined;

		if (suggested) {
			try {
				const chess = new Chess();
				for (let i = 0; i < ply; i++) chess.move(moves[i]);
				const move = chess.move(suggested);
				if (move)
					bestMove = `${move.from}${move.to}${move.promotion ?? ""}`;
			} catch {
				// Not legal in this position — leave the arrow off rather than
				// pointing the player at a move that cannot be played.
			}
		}

		const note = SAMPLE_MOVE_NOTES[ply];
		out[ply] = {
			ply,
			fen: fenAtPly(moves, ply),
			evalPawns: pawns,
			...(bestMove ? { bestMove } : {}),
			...(note ? note : {}),
		};
	}

	return out;
}

/**
 * Put the study game on the board, opened on its error.
 *
 * This is a demonstration, not a record: it is loaded only when the player has
 * asked for nothing themselves, and any real PGN or synced game replaces it.
 */
export function loadSampleGame(): void {
	const store = useAnalysisStore.getState();
	const moves = sampleMoves();
	store.loadMoves(moves);
	useAnalysisStore.setState({ evals: sampleEvals(), isSample: true });
	store.goToPly(SAMPLE_DEMO_PLY);
}
