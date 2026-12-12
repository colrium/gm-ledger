/**
 * Client for the play-coach endpoints (`/api/coach`).
 *
 * The coach is stateless and advisory: the caller sends a played move (or a
 * position to suggest from), the server judges it with the same engine and
 * note wording as a stored analysis, and the game on screen never waits on
 * the answer. Failures surface as `CoachApiError` with the backend's own
 * message where it sent one.
 */

import { authHeaders } from "./auth";

const BASE = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:3001";

/** One judged move, as returned by `POST /api/coach/comment`. */
export interface CoachComment {
	san: string;
	uci: string;
	classification: string;
	centipawnLoss: number;
	/** Mover-relative evaluations in centipawns (mate clamped to 2000). */
	evalBeforeCp: number;
	evalAfterCp: number;
	bestMoveSan?: string;
	bestMoveUci?: string;
	explanation: string;
}

/** The engine's suggested move, from `POST /api/coach/suggest`. */
export interface CoachSuggestion {
	bestMoveSan: string;
	bestMoveUci: string;
	/** Side-to-move evaluation in centipawns (mate clamped to 2000). */
	evalCp: number;
	mate?: number;
}

/** A coach request failure that carries the HTTP status it came from. */
export class CoachApiError extends Error {
	readonly status?: number;

	constructor(message: string, status?: number) {
		super(message);
		this.name = "CoachApiError";
		this.status = status;
	}
}

function coachErrorMessage(status: number): string {
	if (status === 401) return "Sign in from the top bar to use the coach.";
	if (status === 400) return "The coach cannot judge that move here.";
	if (status === 429) return "Slow down: the coach is limited to 60 calls a minute.";
	if (status === 503) return "The engine is unavailable right now. Retry in a moment.";
	return `The coach request failed (HTTP ${status}).`;
}

async function failure(res: Response): Promise<CoachApiError> {
	const payload = (await res.json().catch(() => null)) as {
		message?: string | string[];
	} | null;
	const message = Array.isArray(payload?.message)
		? payload.message[0]
		: payload?.message;
	return new CoachApiError(
		typeof message === "string" && message ? message : coachErrorMessage(res.status),
		res.status,
	);
}

async function request<T>(path: string, body: unknown): Promise<T> {
	const res = await fetch(`${BASE}${path}`, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			...authHeaders(),
		},
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(30_000),
	}).catch(() => {
		throw new CoachApiError("Could not reach the backend: is it running?");
	});
	if (!res.ok) throw await failure(res);
	return (await res.json()) as T;
}

/** Judge a move that has been played, from the position it was played in. */
export async function commentOnMove(
	fenBefore: string,
	san: string,
): Promise<CoachComment> {
	return request<CoachComment>("/api/coach/comment", { fenBefore, san });
}

/** Ask for the engine's move in a position, without playing it. */
export async function suggestMove(fen: string): Promise<CoachSuggestion> {
	return request<CoachSuggestion>("/api/coach/suggest", { fen });
}
