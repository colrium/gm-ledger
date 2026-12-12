"use client";

import { Chess } from "chess.js";
import { create } from "zustand";
import { STARTING_FEN } from "@/app/core/types";
import type { GameDetail } from "@/app/lib/api";

export interface AnalysisEval {
	ply: number;
	fen: string;
	evalPawns: number; // white-centric
	bestMove?: string;
	/** Engine line from this position, space-separated UCI. */
	pv?: string;
	mate?: number;
	/** Stored classification of the move that produced this position. */
	classification?: string;
	/** Stored engine note for that move. */
	explanation?: string;
}

export type AnalysisStatus =
	| "PENDING"
	| "RUNNING"
	| "COMPLETED"
	| "FAILED"
	| "CANCELLED";

/** Aggregate of a persisted `GameAnalysis` row (no per-move data). */
export interface AnalysisSummary {
	status: AnalysisStatus;
	depth: number;
	accuracyWhite: number | null;
	accuracyBlack: number | null;
	/** Estimated rating from average centipawn loss; null for short samples. */
	ratingWhite?: number | null;
	ratingBlack?: number | null;
	blunderCount: number;
	mistakeCount: number;
	inaccuracyCount: number;
	completedAt: string | null;
}

interface AnalysisState {
	/** SAN moves of the loaded game. */
	moves: string[];
	/** Current viewing ply (0 = starting position). */
	currentPly: number;
	/** Cached evaluations keyed by ply index (0 = eval before move 1). */
	evals: Record<number, AnalysisEval>;
	/** FEN at currentPly (derived on navigation). */
	fenAtPly: string;
	/** True while engine evaluations are being fetched. */
	analyzing: boolean;
	orientation: "w" | "b";
	/** True while the board is showing the synthetic study game. */
	isSample: boolean;
	/** Backend game this workspace is showing (null for PGN / sample). */
	sourceGameId: string | null;
	/** Metadata for `sourceGameId` (players, platform, result, …). */
	gameDetails: GameDetail | null;
	/** Stored analysis summary for `sourceGameId`, when one exists. */
	analysis: AnalysisSummary | null;
	analysisLoading: boolean;
	analysisError: string | null;

	loadMoves: (moves: string[]) => void;
	setSourceGameId: (gameId: string | null) => void;
	setGameDetails: (game: GameDetail | null) => void;
	setAnalysis: (analysis: AnalysisSummary | null) => void;
	setAnalysisLoading: (v: boolean) => void;
	setAnalysisError: (message: string | null) => void;
	/** Merge stored per-ply evaluations into the cache. */
	mergeEvals: (evals: Record<number, AnalysisEval>) => void;
	goToPly: (ply: number) => void;
	next: () => void;
	prev: () => void;
	first: () => void;
	last: () => void;
	setEval: (ply: number, evalData: Omit<AnalysisEval, "ply">) => void;
	setAnalyzing: (v: boolean) => void;
	flipOrientation: () => void;
}

/** Derive the FEN at a given ply by replaying moves. */
export function fenAtPly(moves: string[], ply: number): string {
	const chess = new Chess();
	for (let i = 0; i < ply && i < moves.length; i++) {
		try {
			chess.move(moves[i]);
		} catch {
			break;
		}
	}
	return chess.fen();
}

export const useAnalysisStore = create<AnalysisState>((set, get) => ({
	moves: [],
	currentPly: 0,
	evals: {},
	fenAtPly: STARTING_FEN,
	analyzing: false,
	orientation: "w",
	isSample: false,
	sourceGameId: null,
	gameDetails: null,
	analysis: null,
	analysisLoading: false,
	analysisError: null,

	loadMoves: (moves) =>
		set({
			moves,
			currentPly: 0,
			evals: {},
			fenAtPly: STARTING_FEN,
			analyzing: false,
			isSample: false,
			sourceGameId: null,
			gameDetails: null,
			analysis: null,
			analysisLoading: false,
			analysisError: null,
		}),

	setSourceGameId: (sourceGameId) => set({ sourceGameId }),
	setGameDetails: (gameDetails) => set({ gameDetails }),
	setAnalysis: (analysis) => set({ analysis }),
	setAnalysisLoading: (analysisLoading) => set({ analysisLoading }),
	setAnalysisError: (analysisError) => set({ analysisError }),

	mergeEvals: (evals) =>
		set((state) => ({ evals: { ...state.evals, ...evals } })),

	goToPly: (ply) => {
		const { moves } = get();
		const clamped = Math.max(0, Math.min(moves.length, ply));
		set({ currentPly: clamped, fenAtPly: fenAtPly(moves, clamped) });
	},

	next: () => get().goToPly(get().currentPly + 1),
	prev: () => get().goToPly(get().currentPly - 1),
	first: () => get().goToPly(0),
	last: () => get().goToPly(get().moves.length),

	setEval: (ply, evalData) =>
		set((state) => ({
			evals: {
				...state.evals,
				[ply]: { ...state.evals[ply], ply, ...evalData },
			},
		})),

	setAnalyzing: (v) => set({ analyzing: v }),

	flipOrientation: () =>
		set((state) => ({ orientation: state.orientation === "w" ? "b" : "w" })),
}));
