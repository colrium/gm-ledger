/**
 * Client for the spaced-repetition review endpoints. The server owns the
 * answer: `bestMove` and the engine line are only returned by an attempt, never
 * by the due list.
 */

import { authHeaders } from "./auth";

const BASE = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:3001";

export type ReviewSource = "game" | "repertoire";

export interface ReviewCard {
	id: string;
	fenBefore: string;
	sideToMove: "w" | "b";
	dueAt: string;
	/** Days until the next review. */
	interval: number;
	ease: number;
	lapses: number;
	reps: number;
	/** Highest hint level already revealed for this attempt. */
	hintLevel: number;
	source: ReviewSource;
	gameId: string | null;
	san: string | null;
	ply: number | null;
	classification: string | null;
}

export interface ReviewQueue {
	data: ReviewCard[];
	/** Cards due right now, not just this page. */
	total: number;
}

export interface ReviewAttemptResult {
	correct: boolean;
	expected: { uci: string; san: string | null };
	/** Stored engine line in SAN, revealed only after answering. */
	pv: string[];
	interval: number;
	ease: number;
	lapses: number;
	reps: number;
	dueAt: string;
}

export interface ReviewHint {
	level: number;
	text: string;
	square: string | null;
}

export class ReviewApiError extends Error {
	readonly status?: number;

	constructor(message: string, status?: number) {
		super(message);
		this.name = "ReviewApiError";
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
		throw new ReviewApiError(
			res.status === 401
				? "Sign in from the top bar to review your own mistakes."
				: (message ?? `Review request failed (${res.status}).`),
			res.status,
		);
	}
	return (await res.json()) as T;
}

export const reviewApi = {
	due: (take = 20) => request<ReviewQueue>(`/api/review/due?take=${take}`),

	/** `fen` is the card's position; the server judges the move. */
	attempt: (cardId: string, body: { fen: string; move: string }) =>
		request<ReviewAttemptResult>(
			`/api/review/${encodeURIComponent(cardId)}/attempt`,
			{ method: "POST", body: JSON.stringify(body) },
		),

	/** One progressive hint; the server decides the level. */
	hint: (cardId: string) =>
		request<ReviewHint>(`/api/review/${encodeURIComponent(cardId)}/hint`, {
			method: "POST",
		}),
};
