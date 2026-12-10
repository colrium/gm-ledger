/**
 * Client for the puzzle trainer endpoints. The server judges every move: the
 * client only renders what it answers, so a wrong move can never "solve" a
 * puzzle locally.
 */

import { authHeaders } from "./auth";

const BASE = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:3001";

export interface PuzzleSession {
	sessionId: string;
	status: "ACTIVE" | "SOLVED" | "ABANDONED";
	/** Server-measured time since the session started. */
	elapsedMs: number;
	wrongMoves: number;
	/** Highest hint level revealed (0 = none). */
	hintsUsed: number;
}

export interface Puzzle {
	id: string;
	/** Position to solve (after the opponent's setup move). */
	fen: string;
	playerColor: "w" | "b";
	rating: number;
	themes: string[];
	gameUrl: string | null;
	openingTags: string[];
	moveCount: number;
	/** Opaque solve session opened by the server for this puzzle. */
	sessionId: string;
	session: PuzzleSession;
}

export interface PuzzleHint {
	level: number;
	text: string;
	/** Square to highlight, when the level names one. */
	square: string | null;
	session: PuzzleSession;
}

export interface PuzzleReply {
	uci: string;
	san: string;
	fen: string;
}

export interface PuzzleAttemptResult {
	correct: boolean;
	reply: PuzzleReply | null;
	solved: boolean;
	retries: number;
	/** Server-measured final duration, present when this attempt solved it. */
	durationMs?: number;
	solution?: { san: string; uci: string }[];
	session: PuzzleSession;
}

export interface PuzzleThemeStats {
	theme: string;
	attempted: number;
	solved: number;
	accuracy: number;
}

export interface PuzzleStats {
	rating: number;
	solved: number;
	attempts: number;
	accuracy: number;
	streak: number;
	bestStreak: number;
	themes: PuzzleThemeStats[];
}

export class PuzzleApiError extends Error {
	readonly status?: number;

	constructor(message: string, status?: number) {
		super(message);
		this.name = "PuzzleApiError";
		this.status = status;
	}
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
	const res = await fetch(`${BASE}${path}`, {
		...init,
		headers: {
			"Content-Type": "application/json",
			...authHeaders(),
			...(init?.headers ?? {}),
		},
		signal: AbortSignal.timeout(20_000),
	});
	if (!res.ok) {
		const payload = (await res.json().catch(() => null)) as {
			message?: string | string[];
		} | null;
		const message = Array.isArray(payload?.message)
			? payload.message[0]
			: payload?.message;
		throw new PuzzleApiError(
			res.status === 401
				? "Sign in from the top bar to solve puzzles."
				: (message ?? `Puzzle request failed (${res.status}).`),
			res.status,
		);
	}
	return (await res.json()) as T;
}

export const puzzlesApi = {
	next: (params: { theme?: string; minRating?: number; maxRating?: number } = {}) => {
		const qs = new URLSearchParams();
		if (params.theme) qs.set("theme", params.theme);
		if (params.minRating !== undefined) qs.set("minRating", String(params.minRating));
		if (params.maxRating !== undefined) qs.set("maxRating", String(params.maxRating));
		const suffix = qs.toString() ? `?${qs.toString()}` : "";
		return request<Puzzle>(`/api/puzzles/next${suffix}`);
	},

	/** `fen` is the position the move was played in; the server judges it. */
	attempt: (
		puzzleId: string,
		body: { sessionId: string; fen: string; move: string },
	) =>
		request<PuzzleAttemptResult>(
			`/api/puzzles/${encodeURIComponent(puzzleId)}/attempt`,
			{ method: "POST", body: JSON.stringify(body) },
		),

	/** One progressive hint; the server decides the level and the wording. */
	hint: (puzzleId: string, sessionId: string) =>
		request<PuzzleHint>(
			`/api/puzzles/${encodeURIComponent(puzzleId)}/hint`,
			{ method: "POST", body: JSON.stringify({ sessionId }) },
		),

	stats: () => request<PuzzleStats>("/api/puzzles/stats"),

	/**
	 * State confidence once, before the first move. The calibration curve is
	 * built from what the server stores here, never from local state.
	 */
	setConfidence: (puzzleId: string, sessionId: string, confidence: number) =>
		request<{ confidence: number; sessionId: string }>(
			`/api/puzzles/${encodeURIComponent(puzzleId)}/confidence`,
			{ method: "POST", body: JSON.stringify({ sessionId, confidence }) },
		),
};
