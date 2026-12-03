import {
	UnknownPlatformUserError,
	type FetchOptions,
	type NormalizedGame,
	type PlatformName,
	type WhiteCentricResult,
} from './platforms.types';

const API_BASE = 'https://api.chess.com/pub';
const USER_AGENT = 'GML/0.1 (chess analysis platform)';
/** Delay between archive requests so full backfills stay polite. */
const REQUEST_GAP_MS = 1200;

interface ChessComGame {
	url: string;
	pgn?: string;
	time_control?: string;
	time_class?: string;
	rated?: boolean;
	rules?: string; // "chess", "chess960", "bughouse", …
	white: { username: string; result: string; rating?: number };
	black: { username: string; result: string; rating?: number };
	end_time: number;
	eco?: string;
}

/** Minimal chess.com PubAPI adapter (no auth needed for public archives). */
export class ChessComAdapter {
	readonly platform: PlatformName = 'CHESS_COM';

	async fetchGames(
		username: string,
		opts: FetchOptions = {},
	): Promise<NormalizedGame[]> {
		await this.assertPlayerExists(username.toLowerCase());
		const archives = await this.listArchives(username.toLowerCase());
		const since = opts.since?.getTime() ?? 0;
		// Archives are `.../games/YYYY/MM` — keep only months that can hold
		// games newer than the cursor, oldest first for stable backfills.
		const wanted = archives.filter((url) => {
			const m = /\/(\d{4})\/(\d{2})$/.exec(url);
			if (!m) return true;
			const monthEnd = new Date(
				Number(m[1]),
				Number(m[2]),
				0,
				23,
				59,
				59,
			).getTime();
			return monthEnd >= since;
		});

		const games: NormalizedGame[] = [];
		for (let i = 0; i < wanted.length; i++) {
			const body = await this.getJson<{ games?: ChessComGame[] }>(
				wanted[i],
			);
			for (const g of body.games ?? []) {
				const normalized = this.normalize(g);
				if (
					normalized.playedAt &&
					normalized.playedAt.getTime() < since
				)
					continue;
				games.push(normalized);
			}
			// No `max` means the whole archive: a first import must store every
			// game, not the newest page. A caller-supplied cap stops early instead.
			if (opts.max && games.length >= opts.max) break;
			// Politeness gap between months; the last one needs no wait.
			if (i < wanted.length - 1) await sleep(REQUEST_GAP_MS);
		}

		games.sort(
			(a, b) =>
				(b.playedAt?.getTime() ?? 0) - (a.playedAt?.getTime() ?? 0),
		);
		return opts.max ? games.slice(0, opts.max) : games;
	}

	/**
	 * Newest `max` games, newest first. The archive list is walked from the
	 * newest month backwards: `fetchGames` reads archives oldest first (stable
	 * backfills), which would import a player's first months instead of their
	 * last five games.
	 */
	async fetchNewestGames(username: string, max: number): Promise<NormalizedGame[]> {
		await this.assertPlayerExists(username.toLowerCase());
		const archives = await this.listArchives(username.toLowerCase());
		const games: NormalizedGame[] = [];
		for (let i = archives.length - 1; i >= 0; i--) {
			const body = await this.getJson<{ games?: ChessComGame[] }>(archives[i]!);
			for (const g of body.games ?? []) games.push(this.normalize(g));
			if (games.length >= max) break;
			if (i > 0) await sleep(REQUEST_GAP_MS);
		}
		games.sort(
			(a, b) =>
				(b.playedAt?.getTime() ?? 0) - (a.playedAt?.getTime() ?? 0),
		);
		return games.slice(0, max);
	}

	/**
	 * A 404 from the player endpoint means there is no such user. Without this
	 * probe the archive list came back empty and the sync looked successful
	 * with `{imported: 0, skipped: 0}` — indistinguishable from a real account
	 * that has not played yet.
	 */
	private async assertPlayerExists(username: string): Promise<void> {
		const res = await fetch(
			`${API_BASE}/player/${encodeURIComponent(username)}`,
			{
				headers: { 'User-Agent': USER_AGENT },
			},
		);
		if (res.ok) return;
		if (res.status === 404) {
			throw new UnknownPlatformUserError('CHESS_COM', username);
		}
		// 429/5xx: the archive walk below has the backoff/retry handling, so let
		// it surface the problem rather than duplicating the policy here.
	}

	/** All monthly archive URLs for a player (used by backfills). */
	async listArchives(username: string): Promise<string[]> {
		const body = await this.getJson<{ archives?: string[] }>(
			`${API_BASE}/player/${username}/games/archives`,
		);
		return body.archives ?? [];
	}

	/** GET with exponential backoff on 429/5xx (honours Retry-After). */
	private async getJson<T>(url: string, attempt = 0): Promise<T> {
		const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
		if (res.ok) return (await res.json()) as T;
		if ((res.status === 429 || res.status >= 500) && attempt < 5) {
			const retryAfter = Number(res.headers.get('retry-after') ?? NaN);
			const delay = Number.isFinite(retryAfter)
				? retryAfter * 1000
				: Math.min(30_000, 1000 * 2 ** attempt);
			await sleep(delay);
			return this.getJson<T>(url, attempt + 1);
		}
		if (res.status === 404) return {} as T; // no archives / unknown user
		throw new Error(`chess.com API error ${res.status} for ${url}`);
	}

	private normalize(g: ChessComGame): NormalizedGame {
		return {
			platform: 'CHESS_COM',
			externalId: g.url,
			pgn: g.pgn ?? '',
			timeControl: g.time_control,
			timeClass: this.mapTimeClass(g.time_class),
			rated: g.rated,
			whiteUsername: g.white.username,
			blackUsername: g.black.username,
			whiteRating: g.white.rating,
			blackRating: g.black.rating,
			result: this.mapResult(g.white.result),
			endReason: this.mapEndReason(g),
			variant: g.rules === 'chess' || !g.rules ? 'Standard' : g.rules,
			playedAt: new Date(g.end_time * 1000),
		};
	}

	/**
	 * The platform's termination code: the loser's result (checkmated, timeout,
	 * resigned, abandoned) or the shared draw code. Stored verbatim; the UI
	 * turns it into a label.
	 */
	private mapEndReason(g: ChessComGame): string {
		const white = g.white.result;
		if (white !== 'win' && !DRAW_CODES.has(white)) return white;
		if (g.black.result !== 'win' && !DRAW_CODES.has(g.black.result)) {
			return g.black.result;
		}
		return white;
	}

	private mapTimeClass(tc?: string): NormalizedGame['timeClass'] {
		switch (tc) {
			case 'bullet':
				return 'BULLET';
			case 'blitz':
				return 'BLITZ';
			case 'rapid':
				return 'RAPID';
			case 'classical':
				return 'CLASSICAL';
			case 'daily':
				return 'DAILY';
			case 'correspondence':
				return 'CORRESPONDENCE';
			default:
				return 'UNKNOWN';
		}
	}

	/**
	 * White-centric outcome: chess.com reports per-player codes, so the
	 * *white* player's code decides (`win` = White won).
	 */
	private mapResult(whiteResult: string): WhiteCentricResult {
		if (whiteResult === 'win') return 'WIN';
		if (DRAW_CODES.has(whiteResult)) return 'DRAW';
		return 'LOSS';
	}
}

const DRAW_CODES = new Set([
	'agreed',
	'repetition',
	'stalemate',
	'insufficient',
	'50move',
	'timevsinsufficient',
]);

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}
