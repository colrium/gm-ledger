/**
 * Client for backend progress + coaching endpoints.
 * All methods return null-safe fallbacks so the dashboard can render
 * empty states when the backend is offline or has no data.
 */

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
			signal: AbortSignal.timeout(10_000),
		});
		if (!res.ok) return null;
		return (await res.json()) as T;
	} catch {
		return null;
	}
}

export const progressApi = {
	timeline: (userId: string, take = 90) =>
		get<ProgressSnapshot[]>(`/api/progress/timeline?userId=${encodeURIComponent(userId)}&take=${take}`),

	summary: (userId: string, days = 30) =>
		get<ProgressSummary>(`/api/progress/summary?userId=${encodeURIComponent(userId)}&days=${days}`),
};
