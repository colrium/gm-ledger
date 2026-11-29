/**
 * Client for the backend engine endpoints.
 * Works with or without a running backend (callers must handle errors).
 */

import { authHeaders } from "./auth";
import { requestOverSocket } from "@/app/utils/socket";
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
	/** Engine's best move in `fenBefore` (the arrow for this ply), UCI. */
	bestMove?: string | null;
	/** The move actually played at this ply, UCI. */
	playedUci?: string | null;
	/** Principal variation from `fenBefore`, space-separated UCI. */
	pv?: string | null;
	fenBefore: string;
	/** White-centric pawns, like `evaluateFen` results. */
	evalBefore: number;
	evalAfter: number;
	centipawnLoss: number;
	classification: string;
	/** Engine-grounded review note generated with the run. */
	explanation?: string | null;
}

/** A persisted `GameAnalysis` with its per-move rows. */
export interface StoredAnalysis extends AnalysisSummary {
	id: string;
	gameId: string;
	/** Engine build that produced the run (`id name`). */
	engineVersion?: string | null;
	moves: StoredMoveAnalysis[];
}

/**
 * Answer to "what is stored for this game?".
 *
 * "none" is a real answer: the game exists and has never been analysed
 * (HTTP 404). Auth failures, rate limits, server errors and an unreachable
 * backend are "error" — collapsing those into null made an outage look
 * exactly like an unanalysed game.
 */
export type StoredAnalysisResult =
	| { kind: "found"; analysis: StoredAnalysis }
	| { kind: "none" }
	| { kind: "error"; message: string };

function storedAnalysisErrorMessage(status: number): string {
	if (status === 401) return "Sign in to load stored analysis.";
	if (status === 403) return "That game belongs to a different account.";
	if (status === 429) {
		return "Too many requests — wait a minute and try again.";
	}
	return `Could not load stored analysis (HTTP ${status}).`;
}

/** Stored analysis for a game, distinguishing "none" from "could not load". */
export async function fetchStoredAnalysis(
	gameId: string,
): Promise<StoredAnalysisResult> {
	try {
		const res = await fetch(
			`${BASE}/api/analysis/${encodeURIComponent(gameId)}`,
			{
				headers: { ...authHeaders() },
				signal: AbortSignal.timeout(15_000),
			},
		);
		if (res.status === 404) return { kind: "none" };
		if (!res.ok) {
			return {
				kind: "error",
				message: storedAnalysisErrorMessage(res.status),
			};
		}
		const data = (await res.json()) as StoredAnalysis;
		if (!Array.isArray(data?.moves)) {
			return {
				kind: "error",
				message: "The backend returned an unreadable analysis.",
			};
		}
		return { kind: "found", analysis: data };
	} catch {
		return {
			kind: "error",
			message: "Could not reach the backend to load stored analysis.",
		};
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
 * Queue (or re-queue) Stockfish over a stored game.
 *
 * The server answers 202 with the PENDING row immediately — the run is a
 * background job. Callers follow it by polling `fetchStoredAnalysis` or by
 * listening on the `game:{gameId}` socket room, never by holding a request
 * open for a whole-game search.
 */
export async function startAnalysis(
	gameId: string,
	depth = 16,
): Promise<StoredAnalysis> {
	const path = `${BASE}/api/analysis/${encodeURIComponent(gameId)}/run?depth=${depth}`;
	const res = await fetch(path, {
		method: "POST",
		headers: { "Content-Type": "application/json", ...authHeaders() },
		signal: AbortSignal.timeout(15_000),
	}).catch(() => {
		throw new Error("Could not reach the backend to start analysis.");
	});
	if (!res.ok) throw new Error(analysisErrorMessage(res.status));

	// Re-read the row so the caller gets the full shape (moves array included)
	// rather than the background receipt alone.
	const stored = await fetchStoredAnalysis(gameId);
	if (stored.kind === "found") return stored.analysis;
	if (stored.kind === "error") throw new Error(stored.message);
	throw new Error("Analysis was queued but its stored status could not be loaded.");
}

interface AnalysisStartAck {
	ok: boolean;
	gameId?: string;
	status?: string;
	error?: string;
}

/**
 * Start a run over the authenticated socket, with HTTP as the fallback.
 *
 * The socket saves a round trip and shares the room the panel already
 * subscribed to, but it is never required: no connection, a missing ack or a
 * refused socket start all fall through to `startAnalysis` (POST), whose queue
 * coalesces per game so a duplicated request cannot run the engine twice.
 */
export async function requestAnalysis(
	gameId: string,
	depth = 16,
): Promise<StoredAnalysis> {
	const ack = await requestOverSocket<AnalysisStartAck>("analyze:start", {
		gameId,
		depth,
	});
	if (ack?.ok) {
		const stored = await fetchStoredAnalysis(gameId);
		if (stored.kind === "found") return stored.analysis;
		if (stored.kind === "error") throw new Error(stored.message);
	}
	return startAnalysis(gameId, depth);
}

/**
 * Stop an in-flight run. The row becomes CANCELLED and keeps no results;
 * `cancelled: false` means nothing was queued or running any more.
 */
export async function cancelAnalysis(
	gameId: string,
): Promise<{ cancelled: boolean }> {
	const res = await fetch(
		`${BASE}/api/analysis/${encodeURIComponent(gameId)}/cancel`,
		{
			method: "POST",
			headers: { "Content-Type": "application/json", ...authHeaders() },
			signal: AbortSignal.timeout(15_000),
		},
	).catch(() => {
		throw new Error("Could not reach the backend to cancel the run.");
	});
	if (!res.ok) throw new Error(analysisErrorMessage(res.status));
	return (await res.json()) as { cancelled: boolean };
}

/** Queue analysis for several games at once (backend caps the batch at 20). */
export async function startBatchAnalysis(
	gameIds: string[],
	depth = 16,
): Promise<{ queued: number }> {
	const res = await fetch(`${BASE}/api/analysis/batch`, {
		method: "POST",
		headers: { "Content-Type": "application/json", ...authHeaders() },
		body: JSON.stringify({ gameIds, depth }),
		signal: AbortSignal.timeout(30_000),
	}).catch(() => {
		throw new Error("Could not reach the backend to queue analysis.");
	});
	if (!res.ok) throw new Error(analysisErrorMessage(res.status));
	return (await res.json()) as { queued: number };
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
