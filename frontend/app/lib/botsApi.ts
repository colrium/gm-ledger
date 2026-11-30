/**
 * Client for the bot endpoints (`GET /api/bots`, `POST /api/bots/move`).
 *
 * The bot is stateless server-side: the client owns the game and sends the FEN
 * it wants a reply in. Errors are surfaced as messages the player can act on
 * ("sign in", "retry") rather than as a frozen board.
 */

import { authHeaders } from "./auth";

const BASE = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:3001";

/** A bot as the catalog exposes it (no engine internals). */
export interface PublicBot {
	id: string;
	label: string;
	rating: number;
	description: string;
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

/** The bot catalog. Throws `BotApiError` when the backend refuses or is down. */
export async function listBots(): Promise<PublicBot[]> {
	const res = await fetch(`${BASE}/api/bots`, {
		headers: { ...authHeaders() },
		signal: AbortSignal.timeout(10_000),
	}).catch(() => {
		throw new BotApiError("Could not reach the backend to load the bots.");
	});
	if (!res.ok) throw new BotApiError(botErrorMessage(res.status), res.status);
	return (await res.json()) as PublicBot[];
}

/** One built profile bot plus how many games its build queued for analysis. */
export interface ProfileBuildResult {
	bot: PublicBot;
	queued: number;
}

/**
 * Build a `profile:<username>` bot from the signed-in player's archive. A 400
 * carries the backend's own message (usually "not enough games"), which is
 * more useful than a generic failure line.
 */
export async function buildProfileBot(
	username: string,
): Promise<ProfileBuildResult> {
	const res = await fetch(
		`${BASE}/api/bots/profile/${encodeURIComponent(username)}`,
		{
			method: "POST",
			headers: { ...authHeaders() },
			signal: AbortSignal.timeout(30_000),
		},
	).catch(() => {
		throw new BotApiError("Could not reach the backend to build the profile.");
	});
	if (!res.ok) {
		const payload = (await res.json().catch(() => null)) as {
			message?: string | string[];
		} | null;
		const message = Array.isArray(payload?.message)
			? payload.message[0]
			: payload?.message;
		throw new BotApiError(
			res.status === 400 && message ? message : botErrorMessage(res.status),
			res.status,
		);
	}
	return (await res.json()) as ProfileBuildResult;
}

/** Ask the bot for a legal move in `fen`. */
export async function requestBotMove(
	fen: string,
	botId: string,
): Promise<BotMove> {
	const res = await fetch(`${BASE}/api/bots/move`, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			...authHeaders(),
		},
		body: JSON.stringify({ fen, botId }),
		signal: AbortSignal.timeout(30_000),
	}).catch(() => {
		throw new BotApiError("Could not reach the backend: the bot did not move.");
	});
	if (!res.ok) throw new BotApiError(botErrorMessage(res.status), res.status);
	return (await res.json()) as BotMove;
}
