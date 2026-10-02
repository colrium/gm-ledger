/**
 * Client for the backend engine endpoints.
 * Works with or without a running backend (callers must handle errors).
 */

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
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ fen, depth }),
			signal: AbortSignal.timeout(60_000),
		});
		if (!res.ok) return null;
		return (await res.json()) as EngineEvaluation;
	} catch {
		return null;
	}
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
