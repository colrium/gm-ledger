/**
 * Client for backend progress + coaching endpoints.
 * All methods return null-safe fallbacks so the dashboard can render
 * empty states when the backend is offline or has no data.
 */

import { authHeaders } from "./auth";

const BASE = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:3001";

export interface ProgressSnapshot {
	date: string;
	rating?: number | null;
	averageAccuracy?: number | null;
	blunderRate?: number | null;
	winRate?: number | null;
	gamesPlayed?: number | null;
}

export interface ProgressSummary {
	gamesPlayed: number;
	averageAccuracy: number | null;
	winRate: number | null;
}

export interface PatternCard {
	id: string;
	title: string;
	detail: string;
	severity: "high" | "medium" | "low";
}

export interface Suggestion {
	id: string;
	title: string;
	detail: string;
	category: "openings" | "tactics" | "time" | "endgame" | "general";
}

async function get<T>(path: string): Promise<T | null> {
	try {
		const res = await fetch(`${BASE}${path}`, {
			headers: authHeaders(),
			signal: AbortSignal.timeout(10_000),
		});
		if (!res.ok) return null;
		return (await res.json()) as T;
	} catch {
		return null;
	}
}

export type GoalStatus = "ACTIVE" | "COMPLETED" | "PAUSED" | "ABANDONED";

/** A `CoachingGoal` row as the backend returns it. */
export interface CoachingGoal {
	id: string;
	title: string;
	description?: string | null;
	target?: string | null;
	status: GoalStatus;
	createdAt: string;
}

export interface CreateGoalInput {
	title: string;
	description?: string;
	target?: string;
}

/** Unlike `get()`, goal mutations surface the backend's reason on failure. */
async function send<T>(path: string, init?: RequestInit): Promise<T> {
	const res = await fetch(`${BASE}${path}`, {
		...init,
		headers: {
			"Content-Type": "application/json",
			...authHeaders(),
			...(init?.headers ?? {}),
		},
		signal: AbortSignal.timeout(15_000),
	});
	if (!res.ok) {
		const body = await res.text().catch(() => "");
		throw new Error(`API ${res.status}: ${body.slice(0, 150)}`);
	}
	return (await res.json()) as T;
}

/** Coaching goals for the signed-in user (user-scoped by the bearer token). */
export const goalsApi = {
	list: (userId: string) =>
		send<CoachingGoal[]>(`/api/goals?userId=${encodeURIComponent(userId)}`),

	create: (userId: string, input: CreateGoalInput) =>
		send<CoachingGoal>("/api/goals", {
			method: "POST",
			body: JSON.stringify({ userId, ...input }),
		}),

	remove: (userId: string, id: string) =>
		send<{ deleted: boolean }>(
			`/api/goals/${encodeURIComponent(id)}?userId=${encodeURIComponent(userId)}`,
			{ method: "DELETE" },
		),
};

export const progressApi = {
	timeline: (userId: string, take = 90) =>
		get<ProgressSnapshot[]>(`/api/progress/timeline?userId=${encodeURIComponent(userId)}&take=${take}`),

	summary: (userId: string, days = 30) =>
		get<ProgressSummary>(`/api/progress/summary?userId=${encodeURIComponent(userId)}&days=${days}`),
};
