/**
 * Typed client for GML backend REST endpoints (platforms, games).
 * The engine-specific client lives in analysisApi.ts.
 */

import { authHeaders } from "./auth";

const BASE = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:3001";

export type PlatformName = "CHESS_COM" | "LICHESS";

export interface GameSummary {
	id: string;
	platform: PlatformName;
	externalId: string;
	timeClass?: string | null;
	rated?: boolean | null;
	whiteUsername?: string | null;
	blackUsername?: string | null;
	openingName?: string | null;
	playedAt?: string | null;
	hasAnalysis?: boolean;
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
}

/** `GameSource` on the backend — there is no `LOCAL`; a game played in the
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

async function request<T>(path: string, init?: RequestInit): Promise<T> {
	const res = await fetch(`${BASE}${path}`, {
		...init,
		headers: {
			"Content-Type": "application/json",
			...authHeaders(),
			...(init?.headers ?? {}),
		},
		signal: AbortSignal.timeout(30_000),
	});
	if (!res.ok) {
		const body = await res.text().catch(() => "");
		throw new Error(`API ${res.status}: ${body.slice(0, 200)}`);
	}
	return (await res.json()) as T;
}

export const api = {
	/** Server truth for Settings — replaces the localStorage cache. */
	listAccounts: (userId: string) =>
		request<PlatformAccountSummary[]>(
			`/api/platforms?userId=${encodeURIComponent(userId)}`,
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

	syncGames: (
		userId: string,
		platform: PlatformName,
		username: string,
		max = 50,
	) =>
		request<SyncResult>("/api/platforms/sync", {
			method: "POST",
			body: JSON.stringify({ userId, platform, username, max }),
		}),

	listGames: (accountId: string, take = 50) =>
		request<GameSummary[]>(`/api/games?accountId=${encodeURIComponent(accountId)}&take=${take}`),

	getGame: (id: string) => request<{ id: string; pgn: string }>(`/api/games/${id}`),

	/** Store a game played in the app (PGN is validated by the backend). */
	createGame: (input: CreateGameInput) =>
		request<{ id: string }>("/api/games", {
			method: "POST",
			body: JSON.stringify(input),
		}),
};
