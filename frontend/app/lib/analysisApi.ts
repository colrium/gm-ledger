/**
 * Client for the backend engine endpoints.
 * Works with or without a running backend (callers must handle errors).
 */

import { authHeaders } from "./auth";
import type { AnalysisSummary } from "@/app/store/analysisStore";

const BASE = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:3001";

export interface EngineEvaluation {
	depth: number;
	cp?: number;
	mate?: number;
	bestMove?: string;
	pv?: string[];
}

/** Evaluate a FEN. Returns null when the backend is unavailable. */
export async function evaluateFen(
	fen: string,
	depth = 16,
): Promise<EngineEvaluation | null> {
	try {
		const res = await fetch(`${BASE}/api/engine/evaluate`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				...authHeaders(),
			},
			body: JSON.stringify({ fen, depth }),
			signal: AbortSignal.timeout(60_000),
		});
		if (!res.ok) return null;
		return (await res.json()) as EngineEvaluation;
	} catch {
		return null;
	}
}

export interface StoredMoveAnalysis {
	ply: number;
	san: string;
	/** Engine's best move in `fenBefore` (the arrow for this ply). */
	uci?: string | null;
	fenBefore: string;
	/** White-centric pawns, like `evaluateFen` results. */
	evalBefore: number;
	evalAfter: number;
	centipawnLoss: number;
	classification: string;
}

/** A persisted `GameAnalysis` with its per-move rows. */
export interface StoredAnalysis extends AnalysisSummary {
	id: string;
	gameId: string;
	moves: StoredMoveAnalysis[];
}

/** Stored analysis for a game, or null when it has none / backend is down. */
export async function fetchStoredAnalysis(
	gameId: string,
): Promise<StoredAnalysis | null> {
	try {
		const res = await fetch(
			`${BASE}/api/analysis/${encodeURIComponent(gameId)}`,
			{
				headers: { ...authHeaders() },
				signal: AbortSignal.timeout(15_000),
			},
		);
		if (!res.ok) return null;
		const data = (await res.json()) as StoredAnalysis;
		return Array.isArray(data?.moves) ? data : null;
	} catch {
		return null;
	}
}

function analysisErrorMessage(status: number): string {
	if (status === 401) return "Sign in to run analysis.";
	if (status === 403) return "That game belongs to a different account.";
	if (status === 404) return "That game is no longer in your library.";
	if (status === 429) {
		return "Too many analysis requests — wait a minute and try again.";
	}
	return `Analysis failed (HTTP ${status}).`;
}

/**
 * Run (or re-run) Stockfish over a stored game, then load what it persisted.
 * The run is synchronous server-side, so the request gets a long timeout.
 */
export async function runAnalysis(
	gameId: string,
	depth = 16,
): Promise<StoredAnalysis> {
	const path = `${BASE}/api/analysis/${encodeURIComponent(gameId)}/run?depth=${depth}`;
	const res = await fetch(path, {
		method: "POST",
		headers: { "Content-Type": "application/json", ...authHeaders() },
		signal: AbortSignal.timeout(10 * 60_000),
	}).catch(() => {
		throw new Error("Could not reach the backend to start analysis.");
	});
	if (!res.ok) throw new Error(analysisErrorMessage(res.status));

	const stored = await fetchStoredAnalysis(gameId);
	if (!stored) {
		throw new Error("Analysis finished but its stored results could not be loaded.");
	}
	return stored;
}

/** Backend health check used by the analysis workspace. */
export async function backendAvailable(): Promise<boolean> {
	try {
		const res = await fetch(`${BASE}/api/health`, {
			signal: AbortSignal.timeout(3_000),
		});
		return res.ok;
	} catch {
		return false;
	}
}
