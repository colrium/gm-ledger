import { describe, expect, it } from "vitest";
import { endReasonLabel, resultLabel, resultToneClass } from "./gameResult";

describe("resultLabel", () => {
	it("labels stored results and leaves missing ones blank", () => {
		expect(resultLabel("WIN")).toBe("Win");
		expect(resultLabel("LOSS")).toBe("Loss");
		expect(resultLabel("DRAW")).toBe("Draw");
		expect(resultLabel(null)).toBeNull();
		expect(resultLabel(undefined)).toBeNull();
	});

	it("tones a win and a loss differently", () => {
		expect(resultToneClass("WIN")).toBe("text-best");
		expect(resultToneClass("LOSS")).toBe("text-blunder");
		expect(resultToneClass("DRAW")).toBe("text-muted");
	});
});

describe("endReasonLabel", () => {
	it.each([
		["checkmated", "Checkmate"],
		["timeout", "Timeout"],
		["resigned", "Resignation"],
		["agreed", "Draw agreed"],
		["repetition", "Threefold repetition"],
		["stalemate", "Stalemate"],
		["insufficient", "Insufficient material"],
		["50move", "50-move rule"],
		["timevsinsufficient", "Timeout vs insufficient material"],
		["Time forfeit", "Timeout"],
		["checkmate", "Checkmate"],
		["threefold repetition", "Threefold repetition"],
		["resignation", "Resignation"],
	])("maps %s to %s", (reason, label) => {
		expect(endReasonLabel(reason)).toBe(label);
	});

	it("keeps an unfamiliar platform phrase instead of dropping it", () => {
		expect(endReasonLabel("Rules infraction")).toBe("Rules infraction");
		expect(endReasonLabel("some new code")).toBe("Some new code");
	});

	it("returns null when no reason was stored", () => {
		expect(endReasonLabel(null)).toBeNull();
		expect(endReasonLabel("  ")).toBeNull();
	});
});
