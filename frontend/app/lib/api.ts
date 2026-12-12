/**
 * Typed client for GML backend REST endpoints (platforms, games).
 * The engine-specific client lives in analysisApi.ts.
 */

import { authHeaders } from "./auth";

const BASE = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:3001";

export type PlatformName = "CHESS_COM" | "LICHESS";

export type AnalysisStatus =
	| "PENDING"
	| "RUNNING"
	| "COMPLETED"
	| "FAILED"
	| "CANCELLED";

export interface GameSummary {
	id: string;
	platform: PlatformName;
	externalId: string;
	timeClass?: string | null;
	rated?: boolean | null;
	whiteUsername?: string | null;
	blackUsername?: string | null;
	/** Account-relative outcome, as stored by the import path. */
	result?: GameResult | null;
	/** Platform termination code (`checkmated`, `timeout`, `Time forfeit`…). */
	endReason?: string | null;
	openingName?: string | null;
	playedAt?: string | null;
	/** True only for a COMPLETED analysis (a readable stored review). */
	hasAnalysis?: boolean;
	/** Stored run state, so the library can show queued/running/failed too. */
	analysisStatus?: AnalysisStatus | null;
	accuracyWhite?: number | null;
	accuracyBlack?: number | null;
	/**
	 * White-centric pawns after each ply of a COMPLETED analysis, for the
	 * library evaluation graph. Null for any other run state.
	 */
	evalSeries?: number[] | null;
	/** Classification aligned with `evalSeries` by index. */
	evalClassifications?: string[] | null;
}

/**
 * Full game row from `GET /api/games/:id`, including the linked account.
 * `result` is relative to that account's owner (WIN means they won, whichever
 * colour they had), so the UI labels it "Your result" rather than white/black.
 */
export interface GameDetail {
	id: string;
	platform: PlatformName;
	externalId: string;
	source: GameSource;
	pgn: string;
	finalFen?: string | null;
	timeControl?: string | null;
	timeClass?: string | null;
	rated?: boolean | null;
	whiteUsername?: string | null;
	blackUsername?: string | null;
	whiteRating?: number | null;
	blackRating?: number | null;
	result?: GameResult | null;
	openingName?: string | null;
	playedAt?: string | null;
	endReason?: string | null;
	account?: {
		id: string;
		username: string;
		platform: PlatformName;
	} | null;
}

/**
 * A bot archive from `GET /api/platforms/bot-archives`. Bot builds import
 * into these rows; Settings lists them apart from linked accounts because
 * they never feed the library, progress, repertoire or dashboard.
 */
export interface BotArchiveSummary {
	id: string;
	platform: PlatformName;
	username: string;
	gameCount: number;
	/** Built once from a public archive and shared with every user. */
	shared: boolean;
}

export type GameResult =
	| "WIN"
	| "LOSS"
	| "DRAW"
	| "ABANDONED"
	| "TIMEOUT"
	| "FORFEIT"
	| "UNKNOWN";

/** Query for one page of the user-scoped game stream. */
export interface GameListParams {
	cursor?: string | null;
	take?: number;
	platform?: PlatformName;
	timeClass?: string;
	result?: GameResult;
	opening?: string;
	sort?: "playedAt";
	dir?: "asc" | "desc";
}

/** `{ data, nextCursor }`: `nextCursor` is null on the last page. */
export interface GameListPage {
	data: GameSummary[];
	nextCursor: string | null;
}

export interface SyncResult {
	imported: number;
	skipped: number;
}

/** A linked account as the backend returns it (never includes the token). */
export interface PlatformAccountSummary {
	id: string;
	platform: PlatformName;
	username: string;
	lastSyncAt: string | null;
	createdAt: string;
	gameCount: number;
	/** A private-import token is stored (the token itself is never returned). */
	hasToken?: boolean;
}

/** `GameSource` on the backend: there is no `LOCAL`; a game played in the
 *  app is `MANUAL`. */
export type GameSource = "IMPORTED" | "MANUAL" | "LIVE";

export interface CreateGameInput {
	accountId: string;
	platform: PlatformName;
	externalId: string;
	pgn: string;
	source?: GameSource;
	timeClass?: string;
	whiteUsername?: string;
	blackUsername?: string;
	playedAt?: string;
	endReason?: string;
}

/**
 * The user-facing half of a failed response: the backend's own message when it
 * sent one (Nest answers with `{ statusCode, message, error }`, and validation
 * failures make `message` an array), otherwise the status alone. The raw
 * envelope is never shown.
 */
function errorText(status: number, body: string): string {
	try {
		const parsed = JSON.parse(body) as { message?: unknown };
		const message = Array.isArray(parsed.message)
			? parsed.message.join(", ")
			: parsed.message;
		if (typeof message === "string" && message.trim()) return message;
	} catch {
		/* not JSON: fall through to the status */
	}
	return `Request failed (${status}).`;
}

async function request<T>(
	path: string,
	init?: RequestInit,
	timeoutMs = 30_000,
): Promise<T> {
	let res: Response;
	try {
		res = await fetch(`${BASE}${path}`, {
			...init,
			headers: {
				"Content-Type": "application/json",
				...authHeaders(),
				...(init?.headers ?? {}),
			},
			signal: AbortSignal.timeout(timeoutMs),
		});
	} catch (err) {
		if (err instanceof Error && err.name === "TimeoutError") {
			throw new Error("The backend took too long to respond: try again.");
		}
		throw new Error("Can't reach the backend: check that it is running.");
	}
	if (!res.ok) {
		const body = await res.text().catch(() => "");
		throw new Error(errorText(res.status, body));
	}
	return (await res.json()) as T;
}

export const api = {
	/** Bot archives, listed separately from the linked accounts. */
	listBotArchives: () =>
		request<BotArchiveSummary[]>("/api/platforms/bot-archives"),

	/** Server truth for Settings: replaces the localStorage cache. */
	listAccounts: (userId: string) =>
		request<PlatformAccountSummary[]>(
			`/api/platforms?userId=${encodeURIComponent(userId)}&take=50`,
		),

	/** Removes the account row; its imported games cascade away with it. */
	unlinkAccount: (userId: string, id: string) =>
		request<{ deleted: boolean; gamesDeleted: number }>(
			`/api/platforms/${encodeURIComponent(id)}?userId=${encodeURIComponent(userId)}`,
			{ method: "DELETE" },
		),

	linkAccount: (userId: string, platform: PlatformName, username: string) =>
		request<{ id: string }>("/api/platforms/link", {
			method: "POST",
			body: JSON.stringify({ userId, platform, username }),
		}),

	/**
	 * Imports the player's whole archive on the first sync (every chess.com
	 * monthly archive), so the sync gets its own long budget instead of the
	 * default 30s request timeout. No `max`: a cap here silently truncated the
	 * library to the newest page.
	 */
	syncGames: (userId: string, platform: PlatformName, username: string) =>
		request<SyncResult>(
			"/api/platforms/sync",
			{
				method: "POST",
				body: JSON.stringify({ userId, platform, username }),
			},
			10 * 60_000,
		),

	/** Store a Lichess personal token (validated server-side before saving). */
	setPlatformToken: (
		userId: string,
		platform: PlatformName,
		username: string,
		token: string,
	) =>
		request<{ id: string }>("/api/platforms/token", {
			method: "POST",
			body: JSON.stringify({ userId, platform, username, token }),
		}),

	/** Forget the stored token; public imports keep working. */
	clearPlatformToken: (
		userId: string,
		platform: PlatformName,
		username: string,
	) =>
		request<{ id: string }>("/api/platforms/token", {
			method: "DELETE",
			body: JSON.stringify({ userId, platform, username }),
		}),

	/**
	 * One page of the signed-in user's library across every linked account.
	 * The backend caps a page at 100 rows (20 by default) and returns an
	 * opaque `nextCursor`; callers page deliberately instead of walking the
	 * whole archive.
	 */
	listGamesPage: (params: GameListParams = {}) => {
		const query = new URLSearchParams();
		if (params.cursor) query.set("cursor", params.cursor);
		if (params.take !== undefined) query.set("take", String(params.take));
		if (params.platform) query.set("platform", params.platform);
		if (params.timeClass) query.set("timeClass", params.timeClass);
		if (params.result) query.set("result", params.result);
		if (params.opening) query.set("opening", params.opening);
		if (params.sort) query.set("sort", params.sort);
		if (params.dir) query.set("dir", params.dir);
		const suffix = query.toString() ? `?${query.toString()}` : "";
		return request<GameListPage>(`/api/games${suffix}`);
	},

	getGame: (id: string) => request<GameDetail>(`/api/games/${id}`),

	/** Store a game played in the app (PGN is validated by the backend). */
	createGame: (input: CreateGameInput) =>
		request<{ id: string }>("/api/games", {
			method: "POST",
			body: JSON.stringify(input),
		}),
};
