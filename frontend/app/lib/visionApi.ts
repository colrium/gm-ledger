/**
 * Client for the vision lab endpoints (backend M45). The level shown to the
 * player always comes from these responses; the client never decides one.
 * Offline behaviour is explicit: callers mark unsaved results and offer one
 * retry, and nothing is stored silently.
 */
import { authHeaders } from "./auth";
import type {
	VisionDrill,
	VisionMode,
} from "./vision/drills";

const BASE = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:3001";

export class VisionApiError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "VisionApiError";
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
		signal: AbortSignal.timeout(30_000),
	}).catch(() => {
		throw new VisionApiError("Could not reach the backend: is it running?");
	});
	if (!res.ok) {
		const payload = (await res.json().catch(() => null)) as {
			message?: string | string[];
		} | null;
		const message = Array.isArray(payload?.message)
			? payload.message[0]
			: payload?.message;
		throw new VisionApiError(
			res.status === 401
				? "Sign in from the top bar to save vision results."
				: (message ?? `Request failed (${res.status}).`),
		);
	}
	return (await res.json()) as T;
}

export interface VisionLevelState {
	drill: VisionDrill;
	level: number;
	recommendedLevel: number;
	nextLevel: number | null;
	passAccuracyPercent: number;
	demoteAccuracyPercent: number;
	runsNeeded: number;
	minTotalAttempts: number;
	rule: string;
}

export interface StoredVisionResult {
	id: string;
	userId: string;
	drill: VisionDrill;
	level: number;
	mode: VisionMode;
	attempts: number;
	correct: number;
	score: number;
	durationMs: number;
	details: unknown;
	createdAt: string;
	accuracy: number | null;
}

export interface VisionDrillStats {
	drill: VisionDrill;
	bestScore: number | null;
	runs: number;
	lastTen: StoredVisionResult[];
	accuracyTrend: (number | null)[];
	levelState: VisionLevelState;
}

export interface BlindfoldPlacement {
	square: string;
	color: "w" | "b";
	type: "p" | "n" | "b" | "r" | "q" | "k";
}

export interface BlindfoldDiff {
	correct: BlindfoldPlacement[];
	missing: BlindfoldPlacement[];
	extra: BlindfoldPlacement[];
	total: number;
}

export interface BlindfoldNext {
	token: string;
	fen: string;
	showMs: number;
	source: string;
	level: number;
	pieceCount: number;
}

export const visionApi = {
	storeResult: (input: {
		drill: VisionDrill;
		level: number;
		mode: VisionMode;
		attempts: number;
		correct: number;
		score?: number;
		durationMs: number;
		details?: Record<string, unknown>;
	}) =>
		request<{ result: StoredVisionResult; levelState: VisionLevelState }>(
			"/api/vision/results",
			{ method: "POST", body: JSON.stringify(input) },
		),

	stats: () =>
		request<{ drills: VisionDrillStats[] }>("/api/vision/stats"),

	history: (params: { take?: number; cursor?: string; drill?: VisionDrill } = {}) => {
		const query = new URLSearchParams();
		if (params.take !== undefined) query.set("take", String(params.take));
		if (params.cursor) query.set("cursor", params.cursor);
		if (params.drill) query.set("drill", params.drill);
		const suffix = query.toString() ? `?${query.toString()}` : "";
		return request<{ data: StoredVisionResult[]; nextCursor: string | null }>(
			`/api/vision/history${suffix}`,
		);
	},

	blindfoldNext: (level?: number) =>
		request<BlindfoldNext>(
			`/api/vision/blindfold/next${level !== undefined ? `?level=${level}` : ""}`,
		),

	blindfoldAttempt: (input: {
		token: string;
		placements: BlindfoldPlacement[];
		mode?: VisionMode;
		durationMs?: number;
	}) =>
		request<{
			result: StoredVisionResult;
			levelState: VisionLevelState;
			diff: BlindfoldDiff;
		}>("/api/vision/blindfold/attempt", {
			method: "POST",
			body: JSON.stringify(input),
		}),
};
