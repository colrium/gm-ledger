/**
 * Turn guard for bot play.
 *
 * A bot reply is only valid for the game it was asked in, and only once per
 * position. Two things guard that:
 *
 * - `claim(fen)` refuses a second request for the same position, so a render
 *   or effect re-run cannot double-ask the engine in one turn.
 * - `reset()` starts a new generation, so a reply that arrives after a new
 *   game, take-back or resign is recognised as stale and dropped.
 *
 * Kept as a tiny mutable object (not React state) so the guard lives outside
 * render and is testable on its own.
 */

export interface BotTurnGuard {
	/** Start a new game generation; every outstanding token becomes stale. */
	reset: () => void;
	/**
	 * Claim `fen` for exactly one request. Returns the generation token to
	 * check on arrival, or `null` when this position was already asked for.
	 */
	claim: (fen: string) => number | null;
	/** Allow `fen` to be claimed again (a failed request the player retries). */
	forget: (fen: string) => void;
	/** True when `token` still belongs to the live game. */
	isCurrent: (token: number) => boolean;
}

export function createBotTurnGuard(): BotTurnGuard {
	let generation = 0;
	let claimedFen: string | null = null;

	return {
		reset() {
			generation += 1;
			claimedFen = null;
		},
		claim(fen) {
			if (claimedFen === fen) return null;
			claimedFen = fen;
			return generation;
		},
		forget(fen) {
			if (claimedFen === fen) claimedFen = null;
		},
		isCurrent(token) {
			return token === generation;
		},
	};
}
