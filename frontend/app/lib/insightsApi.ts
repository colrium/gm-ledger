/**
 * Client for the insight surfaces: heatmap, forecast, activity, weekly report,
 * endgame lab, scouting, guess your move and the daily session. Every number
 * comes from the server; these functions only carry it.
 */

import { authHeaders } from "./auth";

const BASE = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:3001";

export class InsightsApiError extends Error {
	readonly status?: number;

	constructor(message: string, status?: number) {
		super(message);
		this.name = "InsightsApiError";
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
		signal: AbortSignal.timeout(60_000),
	});
	if (!res.ok) {
		const payload = (await res.json().catch(() => null)) as {
			message?: string | string[];
		} | null;
		const message = Array.isArray(payload?.message)
			? payload.message[0]
			: payload?.message;
		throw new InsightsApiError(
			res.status === 401
				? "Sign in from the top bar to use this."
				: (message ?? `Request failed (${res.status}).`),
			res.status,
		);
	}
	return (await res.json()) as T;
}

export interface HeatSquare {
	square: string;
	blunders: number;
	mistakes: number;
	inaccuracies: number;
	total: number;
	weight: number;
	sample: { gameId: string; ply: number; san: string } | null;
}

export interface HeatmapReport {
	moves: number;
	squares: HeatSquare[];
	worst: HeatSquare | null;
}

export interface RatingForecast {
	target: number;
	current: number | null;
	slopePerWeek: number;
	daysToTarget: number | null;
	projectedDate: string | null;
	fit: number;
	points: { date: string; rating: number }[];
	reason: string | null;
}

export interface ActivityDay {
	date: string;
	games: number;
	analyses: number;
	puzzles: number;
	reviews: number;
	book: number;
	endgames: number;
	/** Vision runs with at least 10 attempts (backend M45). */
	vision?: number;
	total: number;
}

export interface ActivityReport {
	days: ActivityDay[];
	streak: number;
	longest: number;
	total: number;
}

export interface WeeklyReport {
	from: string;
	to: string;
	games: number;
	wins: number;
	draws: number;
	losses: number;
	winRate: number | null;
	averageAccuracy: number | null;
	puzzlesSolved: number;
	reviewPasses: number;
	bookPasses: number;
	endgameAttempts: number;
	ratingStart: number | null;
	ratingEnd: number | null;
	ratingDelta: number | null;
	streakDays: number;
	bestGame: { id: string; opening: string | null; accuracy: number; result: string | null } | null;
	highlights: string[];
}

export type EndgameKind = "win" | "draw";

export interface EndgameDrill {
	gameId: string;
	ply: number;
	kind: EndgameKind;
	fen: string;
	playerColor: "w" | "b";
	evalBeforePawns: number;
	opening: string | null;
	playedAt: string | null;
	opponent: string | null;
	result: string | null;
}

export interface EndgameAttempt {
	verdict: "converted" | "held" | "failed";
	converted: boolean;
	kind: EndgameKind;
	scorePawns: number;
	playedSan: string | null;
	bestSan: string | null;
	message: string;
}

export interface EndgameStats {
	attempts: number;
	converted: number;
	rate: number | null;
	byKind: { kind: EndgameKind; attempts: number; converted: number; rate: number | null }[];
}

export interface ScoutOpening {
	name: string;
	color: "w" | "b";
	games: number;
	wins: number;
	draws: number;
	losses: number;
	winRate: number | null;
	avgRating: number | null;
}

export interface ScoutPrepLine {
	color: "w" | "b";
	opening: string;
	games: number;
	sans: string[];
	advice: string;
}

export interface ScoutingReport {
	username: string;
	platform: string;
	games: number;
	colors: { color: "w" | "b"; games: number }[];
	repertoire: ScoutOpening[];
	prep: ScoutPrepLine[];
	strengths: ScoutOpening[];
	weaknesses: ScoutOpening[];
	notes: string[];
}

export interface GuessGame {
	id: string;
	whiteUsername: string | null;
	blackUsername: string | null;
	openingName: string | null;
	playedAt: string | null;
	result: string | null;
	accuracy: number | null;
	color: "w" | "b";
}

export interface GuessPosition {
	gameId: string;
	ply: number;
	fen: string;
	playerColor: "w" | "b";
	playedSan: string;
	classification: string;
	opening: string | null;
}

export interface GuessResult {
	guessCp: number | null;
	bestCp: number | null;
	playedCp: number | null;
	better: boolean;
	lossCp: number | null;
	verdict: "great" | "equal" | "behind" | "worse" | "unknown";
	guessSan: string | null;
	playedSan: string;
	bestSan: string | null;
	classification: string;
	guessPawns: number | null;
	bestPawns: number | null;
	playedPawns: number | null;
	message: string;
}

export interface CalibrationBucket {
	from: number;
	to: number;
	sessions: number;
	solved: number;
	stated: number | null;
	actual: number | null;
	gap: number | null;
}

export interface CalibrationReport {
	sessions: number;
	solved: number;
	meanGap: number | null;
	brier: number | null;
	buckets: CalibrationBucket[];
	summary: string | null;
}

export interface DailySessionItem {
	kind: "review" | "book" | "puzzle" | "endgame";
	title: string;
	detail: string;
	href: string;
	count: number | null;
}

export interface DailySession {
	day: string;
	reviewDue: number;
	bookDue: number;
	budgetMinutes: number;
	items: DailySessionItem[];
}

export const insightsApi = {
	heatmap: (userId: string, take = 60) =>
		request<HeatmapReport>(
			`/api/progress/heatmap?userId=${encodeURIComponent(userId)}&take=${take}`,
		),

	forecast: (userId: string, target: number) =>
		request<RatingForecast>(
			`/api/progress/forecast?userId=${encodeURIComponent(userId)}&target=${target}`,
		),

	activity: (userId: string) =>
		request<ActivityReport>(
			`/api/progress/activity?userId=${encodeURIComponent(userId)}`,
		),

	weekly: (userId: string) =>
		request<WeeklyReport>(
			`/api/progress/weekly?userId=${encodeURIComponent(userId)}`,
		),

	session: () => request<DailySession>("/api/training/session"),

	endgame: {
		next: (kind: EndgameKind) =>
			request<EndgameDrill>(`/api/endgames/next?kind=${kind}`),
		attempt: (body: { gameId: string; ply: number; kind: EndgameKind; move: string }) =>
			request<EndgameAttempt>("/api/endgames/attempt", {
				method: "POST",
				body: JSON.stringify(body),
			}),
		stats: () => request<EndgameStats>("/api/endgames/stats"),
	},

	scout: (username: string) =>
		request<ScoutingReport>("/api/scouting/scan", {
			method: "POST",
			body: JSON.stringify({ username }),
		}),

	guess: {
		games: () => request<GuessGame[]>("/api/guess/games"),
		position: (gameId: string) =>
			request<GuessPosition>(`/api/guess/${encodeURIComponent(gameId)}/position`),
		attempt: (gameId: string, ply: number, move: string) =>
			request<GuessResult>(
				`/api/guess/${encodeURIComponent(gameId)}/attempt?ply=${ply}`,
				{ method: "POST", body: JSON.stringify({ move }) },
			),
	},

	calibration: () => request<CalibrationReport>("/api/puzzles/calibration"),
};
