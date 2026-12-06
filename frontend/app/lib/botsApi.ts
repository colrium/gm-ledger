/**
 * Client for the bot endpoints (`/api/bots`).
 *
 * The bot is stateless server-side: the client owns the game and sends the FEN
 * it wants a reply in. A `profile:` bot is built by a background job, so the
 * build returns a job id and its stages arrive over the socket (or by polling
 * the by-username route). Errors are surfaced as messages the player can act
 * on ("sign in", "retry") rather than as a frozen board.
 */

import { authHeaders } from "./auth";

const BASE = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:3001";

/** A bot as the catalog exposes it (no engine internals). */
export interface PublicBot {
	id: string;
	label: string;
	rating: number;
	description: string;
	/** A `profile:` bot this user built, so they may rename or delete it. */
	editable?: boolean;
	/** A `profile:` bot built once from a rival archive every user can play. */
	shared?: boolean;
}

/** A legal reply for the side to move. */
export interface BotMove {
	botId: string;
	uci: string;
	san: string;
	/** Position after the bot's move. */
	fen: string;
	rating: number;
	depth: number;
	/** Profile bots only: their stored opening choice, or an engine pick. */
	source?: "tree" | "engine";
}

export type BotBuildStage =
	| "searching"
	| "importing"
	| "analysing"
	| "done"
	| "failed";

/** One profile build: its stage, its progress and, at the end, its bot. */
export interface BotBuildJob {
	jobId: string;
	username: string;
	stage: BotBuildStage;
	message: string;
	/** Games imported for this build (0 when the archive already had them). */
	imported: number;
	platform: "CHESS_COM" | "LICHESS" | null;
	/** Analyses that finished out of the ones this build started. */
	analysed: { done: number; total: number } | null;
	bot: PublicBot | null;
	queued: number;
	error: string | null;
	done: boolean;
}

/** A bot request failure that carries the HTTP status it came from. */
export class BotApiError extends Error {
	readonly status?: number;

	constructor(message: string, status?: number) {
		super(message);
		this.name = "BotApiError";
		this.status = status;
	}
}

function botErrorMessage(status: number): string {
	if (status === 401) {
		return "Sign in from the top bar to play the bot.";
	}
	if (status === 400) {
		return "The bot cannot move in this position.";
	}
	if (status === 403) {
		return "Only the player who built this bot can edit it.";
	}
	if (status === 404) {
		return "That bot is no longer available: reload the list.";
	}
	if (status === 429) {
		return "Slow down: the bot is limited to 60 moves a minute.";
	}
	if (status === 503) {
		return "The engine is unavailable right now. Retry in a moment.";
	}
	return `The bot request failed (HTTP ${status}).`;
}

/** The backend's own message when it sent one, else the status text. */
async function failure(res: Response): Promise<BotApiError> {
	const payload = (await res.json().catch(() => null)) as {
		message?: string | string[];
	} | null;
	const message = Array.isArray(payload?.message)
		? payload.message[0]
		: payload?.message;
	return new BotApiError(
		typeof message === "string" && message ? message : botErrorMessage(res.status),
		res.status,
	);
}

async function request<T>(
	path: string,
	init?: RequestInit,
	timeoutMs = 30_000,
): Promise<T> {
	const res = await fetch(`${BASE}${path}`, {
		...init,
		headers: {
			"Content-Type": "application/json",
			...authHeaders(),
			...(init?.headers ?? {}),
		},
		signal: AbortSignal.timeout(timeoutMs),
	}).catch(() => {
		throw new BotApiError("Could not reach the backend: is it running?");
	});
	if (!res.ok) throw await failure(res);
	return (await res.json()) as T;
}

/** The bot catalog. Throws `BotApiError` when the backend refuses or is down. */
export async function listBots(): Promise<PublicBot[]> {
	return request<PublicBot[]>("/api/bots", undefined, 10_000);
}

/** Start (or join) a `profile:<username>` build; the answer is a receipt. */
export async function startProfileBuild(
	username: string,
): Promise<BotBuildJob> {
	return request<BotBuildJob>(
		`/api/bots/profile/${encodeURIComponent(username)}`,
		{ method: "POST" },
		20_000,
	);
}

/** The newest build for a username, or null when there has never been one. */
export async function getProfileBuild(
	username: string,
): Promise<BotBuildJob | null> {
	const res = await fetch(
		`${BASE}/api/bots/profile/${encodeURIComponent(username)}/build`,
		{
			headers: { ...authHeaders() },
			signal: AbortSignal.timeout(10_000),
		},
	).catch(() => {
		throw new BotApiError("Could not reach the backend to read the build.");
	});
	if (res.status === 404) return null;
	if (!res.ok) throw await failure(res);
	return (await res.json()) as BotBuildJob;
}

/**
 * Rename a bot this user built. `key` is the stable id suffix, not the
 * display label, so a renamed bot is still found by its own key.
 */
export async function renameProfileBot(
	key: string,
	label: string,
): Promise<{ bot: PublicBot }> {
	return request<{ bot: PublicBot }>(
		`/api/bots/profile/${encodeURIComponent(key)}`,
		{ method: "PATCH", body: JSON.stringify({ label }) },
	);
}

/** Delete a bot this user built; the imported games stay in the archive. */
export async function deleteProfileBot(
	key: string,
): Promise<{ deleted: boolean }> {
	return request<{ deleted: boolean }>(
		`/api/bots/profile/${encodeURIComponent(key)}`,
		{ method: "DELETE" },
	);
}

/** Ask the bot for a legal move in `fen`. */
export async function requestBotMove(
	fen: string,
	botId: string,
): Promise<BotMove> {
	return request<BotMove>("/api/bots/move", {
		method: "POST",
		body: JSON.stringify({ fen, botId }),
	});
}
