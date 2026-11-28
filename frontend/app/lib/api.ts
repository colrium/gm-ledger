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
	linkAccount: (userId: string, platform: PlatformName, username: string) =>
		request<unknown>("/api/platforms/link", {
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
};
