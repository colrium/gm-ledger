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

export interface BookOpeningOption {
	id: string;
	eco: string | null;
	name: string;
	/** SAN of the drill line, so two lines with one name can be told apart. */
	moves: string[];
	/** Plies in the book line this drill uses. */
	plies: number;
	/** How many of those plies are yours. */
	yourMoves: number;
}

export interface BookOpeningPage {
	items: BookOpeningOption[];
	/** True when the search matched more rows than were scanned. */
	truncated: boolean;
	/** True when some items are close names rather than exact matches. */
	approximate: boolean;
}

export type OpeningGroupBy = "family" | "eco";

export interface BookOpeningFamily {
	/** Family name, or ECO code when grouping by ECO. */
	key: string;
	name: string;
	/** Drillable lines in this group for the colour asked for. */
	count: number;
}

export interface BookOpeningVariation extends BookOpeningOption {
	/** True for the line the picker selected. */
	selected: boolean;
	/** 0-based ply where this line leaves the chosen line; -1 for the chosen one. */
	divergesAtPly: number;
	/** The branch move at that ply, null for the chosen line. */
	divergesWith: string | null;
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

export type ReviewOutcome = "clean" | "miss" | "unfinished";

/** One practised line that is due, or the card a review returns. */
export interface ReviewQueueItem {
	/** Opening id, which the trainer loads with `next?openingId=`. */
	id: string;
	eco: string | null;
	name: string;
	/** The colour this line is practised in. */
	color: TrainingColor;
	plies: number;
	/** How many of those plies are yours. */
	yourMoves: number;
	/** Null for a line trained before the schedule existed, or never reviewed. */
	dueAt: string | null;
	lastTrainedAt: string | null;
	/** Consecutive clean passes. */
	reps: number;
	/** Passes left unfinished. */
	lapses: number;
	lastOutcome: ReviewOutcome | null;
}

export interface ReviewQueue {
	items: ReviewQueueItem[];
	/** Rows due in total, which can exceed `items.length` at the cap. */
	due: number;
	/** Earliest future due date, null when nothing is waiting. */
	nextDueAt: string | null;
}

/** The queue card plus the interval a review resolved to. */
export interface ReviewCard extends ReviewQueueItem {
	intervalDays: number;
}

export interface TrainingLineSummary {
	id: string;
	eco: string | null;
	name: string;
	/** Plies in the line this drill uses, so the row can re-select it. */
	plies: number;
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
	next: (color: TrainingColor, openingId?: string) => {
		const params = new URLSearchParams({ color });
		if (openingId) params.set("openingId", openingId);
		return request<BookOpeningDrill>(
			`/api/training/book-openings/next?${params.toString()}`,
		);
	},

	openings: (color: TrainingColor, q?: string) => {
		const params = new URLSearchParams({ color });
		if (q?.trim()) params.set("q", q.trim());
		return request<BookOpeningPage>(
			`/api/training/book-openings?${params.toString()}`,
		);
	},

	families: (color: TrainingColor, by: OpeningGroupBy = "family") => {
		const params = new URLSearchParams({ color, by });
		return request<BookOpeningFamily[]>(
			`/api/training/book-openings/families?${params.toString()}`,
		);
	},

	walkthrough: (openingId: string, color: TrainingColor) => {
		const params = new URLSearchParams({ openingId, color });
		return request<BookOpeningVariation[]>(
			`/api/training/book-openings/walkthrough?${params.toString()}`,
		);
	},

	attempt: (
		openingId: string,
		body: { color: TrainingColor; line: string[]; move: string },
	) =>
		request<BookOpeningAttempt>(
			`/api/training/book-openings/${encodeURIComponent(openingId)}/attempt`,
			{ method: "POST", body: JSON.stringify(body) },
		),

	overview: () => request<TrainingOverview>("/api/training/book-openings/overview"),

	queue: () => request<ReviewQueue>("/api/training/book-openings/queue"),

	review: (
		openingId: string,
		body: { color: TrainingColor; wrong: number; completed: boolean },
	) =>
		request<ReviewCard>(
			`/api/training/book-openings/${encodeURIComponent(openingId)}/review`,
			{ method: "POST", body: JSON.stringify(body) },
		),
};
