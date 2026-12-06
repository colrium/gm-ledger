/**
 * Client for the book opening trainer. The server owns the line and judges
 * every move: the client only sends the SAN prefix and the clicked move.
 */

import { authHeaders } from "./auth";

const BASE = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:3001";

export type TrainingColor = "w" | "b";

export interface BookOpeningDrill {
	id: string;
	eco: string | null;
	name: string;
	color: TrainingColor;
	/** SAN prefix already on the board, opponent replies included. */
	line: string[];
	/** FEN of that prefix. */
	fen: string;
	yourMoveIndex: number;
	/** How many moves are yours in this drill. */
	yourMoves: number;
	plies: number;
}

export interface BookOpeningAttempt {
	correct: boolean;
	/** The book move, revealed only after a wrong attempt. */
	expected: string | null;
	line: string[];
	fen: string;
	completed: boolean;
	color: TrainingColor;
	yourMoves: number;
	plies: number;
}

export interface TrainingLineSummary {
	id: string;
	eco: string | null;
	name: string;
	attempts: number;
	correct: number;
	completed: number;
	lastTrainedAt: string | null;
}

export interface TrainingOverview {
	attempts: number;
	correct: number;
	wrong: number;
	completed: number;
	/** Correct share of your moves, 0 when nothing is stored yet. */
	accuracy: number;
	openingsPractised: number;
	lines: TrainingLineSummary[];
}

export class TrainingApiError extends Error {
	readonly status?: number;

	constructor(message: string, status?: number) {
		super(message);
		this.name = "TrainingApiError";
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
		throw new TrainingApiError(
			res.status === 401
				? "Sign in from the top bar to train openings."
				: (message ?? `Training request failed (${res.status}).`),
			res.status,
		);
	}
	return (await res.json()) as T;
}

export const trainingApi = {
	next: (color: TrainingColor) =>
		request<BookOpeningDrill>(
			`/api/training/book-openings/next?color=${color}`,
		),

	attempt: (
		openingId: string,
		body: { color: TrainingColor; line: string[]; move: string },
	) =>
		request<BookOpeningAttempt>(
			`/api/training/book-openings/${encodeURIComponent(openingId)}/attempt`,
			{ method: "POST", body: JSON.stringify(body) },
		),

	overview: () => request<TrainingOverview>("/api/training/book-openings/overview"),
};
