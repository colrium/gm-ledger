import { describe, expect, it } from "vitest";
import { createBotTurnGuard } from "./botTurn";

const FEN_A = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
const FEN_B = "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2";

describe("createBotTurnGuard", () => {
	it("claims a position exactly once", () => {
		const guard = createBotTurnGuard();
		const token = guard.claim(FEN_A);
		expect(token).not.toBeNull();
		// A re-render / effect re-run in the same turn must not re-ask.
		expect(guard.claim(FEN_A)).toBeNull();
		expect(guard.isCurrent(token!)).toBe(true);
	});

	it("allows a different position in the same game", () => {
		const guard = createBotTurnGuard();
		expect(guard.claim(FEN_A)).not.toBeNull();
		expect(guard.claim(FEN_B)).not.toBeNull();
	});

	it("makes an in-flight reply stale after a new game", () => {
		const guard = createBotTurnGuard();
		const token = guard.claim(FEN_A)!;

		guard.reset();

		expect(guard.isCurrent(token)).toBe(false);
		// The same starting position is requestable again in the new game.
		const next = guard.claim(FEN_A);
		expect(next).not.toBeNull();
		expect(guard.isCurrent(next!)).toBe(true);
	});

	it("drops a stale token after a take-back or resign", () => {
		const guard = createBotTurnGuard();
		const token = guard.claim(FEN_A)!;
		guard.reset();
		expect(guard.isCurrent(token)).toBe(false);
	});

	it("lets a failed request be retried for the same position", () => {
		const guard = createBotTurnGuard();
		const token = guard.claim(FEN_A)!;
		expect(guard.claim(FEN_A)).toBeNull();

		guard.forget(FEN_A);

		expect(guard.claim(FEN_A)).toBe(token);
	});
});
