/**
 * Client for the repertoire report. Everything is computed on the server from
 * the player's own games; this module only carries types and two calls.
 */

import { authHeaders } from "./auth";

const BASE = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:3001";

export type RepertoireColor = "w" | "b";

export interface RepertoireNode {
	color: RepertoireColor;
	fen: string;
	/** The move the player most often played here. */
	san: string | null;
	games: number;
	wins: number;
	draws: number;
	losses: number;
	/** Percent (0-100) over decisive games. */
	winRate: number | null;
	/** Average white-centric eval at ply 12 of the games through this node. */
	avgEvalAtPly12: number | null;
}

export interface RepertoireDeviation {
	color: RepertoireColor;
	fen: string;
	playedSan: string;
	games: number;
	avgCentipawnLoss: number;
	sampleGameIds: string[];
	replacement: string | null;
	replacementSan: string | null;
	source: "engine" | "best-scoring";
}

export interface TrainedNode {
	id: string;
	color: RepertoireColor;
	fen: string;
	san: string;
	source: "ENGINE" | "BEST_SCORING";
}

export interface RepertoirePayload {
	games: number;
	analyzed: number;
	colors: { color: RepertoireColor; games: number }[];
	nodes: RepertoireNode[];
	deviations: RepertoireDeviation[];
	trained: TrainedNode[];
	built: boolean;
}

export interface RepertoireBuildResult {
	games: number;
	analyzed: number;
	deviations: number;
	nodes: number;
	cards: number;
}

export class RepertoireApiError extends Error {
	readonly status?: number;

	constructor(message: string, status?: number) {
		super(message);
		this.name = "RepertoireApiError";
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
		throw new RepertoireApiError(
			res.status === 401
				? "Sign in from the top bar to build your repertoire."
				: (message ?? `Repertoire request failed (${res.status}).`),
			res.status,
		);
	}
	return (await res.json()) as T;
}

export const repertoireApi = {
	report: () => request<RepertoirePayload>("/api/repertoire"),
	build: () =>
		request<RepertoireBuildResult>("/api/repertoire/build", {
			method: "POST",
		}),
};
