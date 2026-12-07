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
	/** Percent (0–100), matching the backend's snapshot rows. */
	winRate: number | null;
}

export type WeaknessSeverity = "high" | "medium" | "low";

/** One detected habit, its evidence, and the practice built around it. */
export interface Weakness {
	id: string;
	kind: string;
	title: string;
	detail: string;
	severity: WeaknessSeverity;
	evidence: {
		games?: number;
		moves?: number;
		blunders?: number;
		lossesOnTime?: number;
		shareOfLosses?: number | null;
		winRate?: number | null;
		accuracy?: number | null;
		sampleGameIds?: string[];
	};
	coaching: {
		why: string;
		practice: string;
		drillTheme?: string;
	};
}

export interface PatternCard {
	id: string;
	title: string;
	detail: string;
	severity: "high" | "medium" | "low";
	/** The backend weakness this card renders; absent for sample cards. */
	weakness?: Weakness;
}

export interface Suggestion {
	id: string;
	title: string;
	detail: string;
	category: "openings" | "tactics" | "time" | "endgame" | "general";
	/** `false` for informational notes that are not worth turning into a goal. */
	actionable?: boolean;
	/** Lichess puzzle theme that drills this weakness, when the backend names one. */
	puzzleTheme?: string;
}

/** The stored-game pattern report (inside the coaching payload). */
export interface PatternReport {
	gamesAnalyzed: number;
	blunderSquares: { square: string; count: number }[];
	phaseProfile: {
		phase: "opening" | "middlegame" | "endgame";
		moves: number;
		avgCentipawnLoss: number;
		blunderRate: number;
		/** Mean per-move accuracy for the phase; absent on older payloads. */
		accuracy?: number | null;
	}[];
	openings: {
		name: string;
		games: number;
		wins: number;
		draws: number;
		losses: number;
		winRate: number | null;
		avgAccuracy: number | null;
		sampleGameIds?: string[];
	}[];
	accuracy?: { games: number; average: number | null };
	timeTrouble?: {
		games: number;
		lossesOnTime: number;
		shareOfLosses: number | null;
		sampleGameIds: string[];
	};
}

/** A rule-generated suggestion as the backend returns it. */
export interface ApiSuggestion {
	id?: string;
	title: string;
	detail: string;
	priority: number;
	kind: string;
	puzzleTheme?: string;
}

/** `GET /api/progress/coaching`: one cached, read-only dashboard payload. */
export interface CoachingPayload {
	patterns: PatternReport;
	weaknesses: Weakness[];
	suggestions: ApiSuggestion[];
}

export interface DashboardTimeClassRow {
	timeClass: string;
	games: number;
	latestRating: number | null;
	averageRating: number | null;
	winRate: number | null;
}

export interface DashboardHour {
	hour: number;
	games: number;
	wins: number;
	draws: number;
	losses: number;
	winRate: number | null;
	accuracy: number | null;
}

export interface DashboardClock {
	gamesWithClock: number;
	moves: number;
	averageSecondsPerMove: number | null;
	averageSecondsLeft: number | null;
	lossesOnTime: number;
	shareOfLosses: number | null;
	byPhase: {
		phase: "opening" | "middlegame" | "endgame";
		moves: number;
		averageSecondsPerMove: number | null;
		averageSecondsLeft: number | null;
	}[];
}

export interface DashboardSwing {
	gameId: string;
	playedAt: string | null;
	timeClass: string | null;
	result: string | null;
	opening: string | null;
	opponent: string | null;
	color: "w" | "b";
	accuracy: number | null;
	swingPawns: number;
	move: {
		ply: number;
		san: string;
		classification: string;
		evalBefore: number;
		evalAfter: number;
		centipawnLoss: number;
	};
}

export interface DashboardPlanItem {
	kind: "review" | "focus" | "analyze";
	title: string;
	detail: string;
	href: string;
}

/** `GET /api/progress/dashboard`: every panel's data in one read. */
export interface DashboardReport {
	generatedAt: string;
	games: number;
	ratingByTimeClass: DashboardTimeClassRow[];
	accuracyByPhase: PatternReport["phaseProfile"];
	clock: DashboardClock;
	hours: DashboardHour[];
	bestHour: { hour: number; winRate: number; games: number } | null;
	openings: PatternReport["openings"];
	puzzle: {
		rating: number;
		solved: number;
		trend: { date: string; rating: number }[];
	};
	swings: DashboardSwing[];
	plan: {
		day: string;
		reviewDue: number;
		items: DashboardPlanItem[];
	};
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

/** One measured window on either side of a goal's adoption. */
export interface GoalOutcomeWindow {
	games: number;
	value: number | null;
}

/**
 * `GET /api/goals/:id/outcome`: the goal's weakness before and after it was
 * adopted. `value` is null when a window has no analysed games with the
 * metric, so the client never turns missing evidence into a zero.
 */
export interface GoalOutcome {
	goalId: string;
	target: string | null;
	metric:
		| "accuracy"
		| "blunder-square"
		| "phase"
		| "opening"
		| "time-trouble"
		| null;
	label: string;
	unit: "percent" | "centipawns" | "per-game" | null;
	basis: "clock" | "result" | null;
	before: GoalOutcomeWindow;
	after: GoalOutcomeWindow;
	delta: number | null;
	improved: boolean | null;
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
	list: (userId: string, status: GoalStatus = "ACTIVE") =>
		send<CoachingGoal[]>(
			`/api/goals?userId=${encodeURIComponent(userId)}&status=${status}&take=100`,
		),

	create: (userId: string, input: CreateGoalInput) =>
		send<CoachingGoal>("/api/goals", {
			method: "POST",
			body: JSON.stringify({ userId, ...input }),
		}),

	update: (
		userId: string,
		id: string,
		input: { status?: GoalStatus; title?: string; description?: string },
	) =>
		send<CoachingGoal>(
			`/api/goals/${encodeURIComponent(id)}?userId=${encodeURIComponent(userId)}`,
			{ method: "PATCH", body: JSON.stringify(input) },
		),

	remove: (userId: string, id: string) =>
		send<{ deleted: boolean }>(
			`/api/goals/${encodeURIComponent(id)}?userId=${encodeURIComponent(userId)}`,
			{ method: "DELETE" },
		),

	outcome: (userId: string, id: string) =>
		send<GoalOutcome>(
			`/api/goals/${encodeURIComponent(id)}/outcome?userId=${encodeURIComponent(userId)}`,
		),
};

export const progressApi = {
	timeline: (userId: string, take = 90) =>
		get<ProgressSnapshot[]>(`/api/progress/timeline?userId=${encodeURIComponent(userId)}&take=${take}`),

	summary: (userId: string, days = 30) =>
		get<ProgressSummary>(`/api/progress/summary?userId=${encodeURIComponent(userId)}&days=${days}`),

	/** Pattern report + suggestions in one request; seeded goals happen on write. */
	coaching: (userId: string) =>
		get<CoachingPayload>(
			`/api/progress/coaching?userId=${encodeURIComponent(userId)}`,
		),

	/** One payload for the eight progress dashboard panels. */
	dashboard: (userId: string) =>
		get<DashboardReport>(
			`/api/progress/dashboard?userId=${encodeURIComponent(userId)}`,
		),
};
