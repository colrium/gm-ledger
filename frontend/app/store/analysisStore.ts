"use client";

import { Chess } from "chess.js";
import { create } from "zustand";
import { STARTING_FEN } from "@/app/core/types";

export interface AnalysisEval {
	ply: number;
	fen: string;
	evalPawns: number; // white-centric
	bestMove?: string;
	mate?: number;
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

	loadMoves: (moves: string[]) => void;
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

	loadMoves: (moves) =>
		set({
			moves,
			currentPly: 0,
			evals: {},
			fenAtPly: STARTING_FEN,
			analyzing: false,
		}),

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
			evals: { ...state.evals, [ply]: { ply, ...evalData } },
		})),

	setAnalyzing: (v) => set({ analyzing: v }),

	flipOrientation: () =>
		set((state) => ({ orientation: state.orientation === "w" ? "b" : "w" })),
}));
