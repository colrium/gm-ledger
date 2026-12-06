import { describe, expect, it } from "vitest";
import {
	toPatternCards,
	toSuggestions,
	toUncoveredSuggestions,
} from "./coaching";
import type { Weakness } from "./progressApi";

const weakness = (overrides: Partial<Weakness> = {}): Weakness => ({
	id: "square:f7",
	kind: "blunder-square",
	title: "Blunders cluster on f7",
	detail: "4 blunders landed on f7 across 9 analyzed games.",
	severity: "high",
	evidence: { games: 9, blunders: 4, sampleGameIds: ["game_7"] },
	coaching: {
		why: "A repeated destination square is a repeated blind spot.",
		practice: "Name the enemy piece that can reach f7 before moving there.",
		drillTheme: "hangingPiece",
	},
	...overrides,
});

describe("toPatternCards", () => {
	it("returns nothing when the backend reported no weaknesses", () => {
		expect(toPatternCards(null)).toEqual([]);
		expect(toPatternCards([])).toEqual([]);
	});

	it("passes every backend weakness through without re-thresholding", () => {
		// Low numbers the old frontend rules would have filtered out. Detection
		// is the backend's job now, so the card must still exist.
		const low = weakness({
			id: "phase:endgame",
			kind: "phase",
			title: "The endgame is where you lose the most",
			detail: "Averaging 65 centipawns lost per endgame move.",
			severity: "low",
			evidence: { games: 2, moves: 5, sampleGameIds: [] },
			coaching: { why: "Concentrated errors.", practice: "Drill rook endings." },
		});

		const cards = toPatternCards([low]);

		expect(cards).toHaveLength(1);
		expect(cards[0]).toMatchObject({
			id: "phase:endgame",
			title: low.title,
			detail: low.detail,
			severity: "low",
			weakness: low,
		});
	});

	it("keeps the backend's severity order and identity", () => {
		const cards = toPatternCards([
			weakness({ id: "time-trouble", kind: "time-trouble", severity: "high" }),
			weakness({ id: "accuracy:average", kind: "accuracy", severity: "medium" }),
		]);
		expect(cards.map((c) => c.id)).toEqual([
			"time-trouble",
			"accuracy:average",
		]);
		expect(cards.map((c) => c.severity)).toEqual(["high", "medium"]);
	});
});

describe("toSuggestions", () => {
	it("maps backend kinds to categories and keeps stable ids", () => {
		const [first, second, third] = toSuggestions([
			{
				id: "phase:middlegame",
				title: "Tighten up your middlegame play",
				detail: "Averaging 80 centipawns.",
				priority: 1,
				kind: "phase",
				puzzleTheme: "middlegame",
			},
			{
				id: "square:f7",
				title: "Blunders cluster on f7",
				detail: "3 blunders.",
				priority: 2,
				kind: "blunder-square",
			},
			{
				id: "time-trouble",
				title: "The clock is deciding 4 of your games",
				detail: "4 losses on time.",
				priority: 3,
				kind: "time-trouble",
			},
		]);
		expect(first.id).toBe("phase:middlegame");
		expect(first.category).toBe("general");
		expect(first.actionable).toBe(true);
		// The backend already names the drill; the view model must keep it.
		expect(first.puzzleTheme).toBe("middlegame");
		expect(second.category).toBe("tactics");
		expect(second.puzzleTheme).toBeUndefined();
		expect(third.category).toBe("time");
	});

	it("marks info suggestions as not adoptable", () => {
		const [info] = toSuggestions([
			{
				id: "info:first-games",
				title: "Sync and analyze your first games",
				detail: "Link a platform account.",
				priority: 0,
				kind: "info",
			},
		]);
		expect(info.actionable).toBe(false);
		expect(toSuggestions(null)).toEqual([]);
	});
});

describe("toUncoveredSuggestions", () => {
	const weaknesses = [weakness({ id: "square:f7", kind: "blunder-square" })];
	const suggestions = toSuggestions([
		{
			id: "square:f7",
			title: "Blunders cluster on f7",
			detail: "4 blunders landed on f7.",
			priority: 1,
			kind: "blunder-square",
		},
		{
			id: "info:first-games",
			title: "Sync and analyze your first games",
			detail: "Link a platform account.",
			priority: 0,
			kind: "info",
		},
	]);

	it("drops suggestions whose ids a weakness card already shows", () => {
		expect(toUncoveredSuggestions(suggestions, weaknesses).map((s) => s.id)).toEqual([
			"info:first-games",
		]);
	});

	it("keeps the feed untouched when no card covers it", () => {
		expect(toUncoveredSuggestions(suggestions, null).map((s) => s.id)).toEqual([
			"square:f7",
			"info:first-games",
		]);
		expect(toUncoveredSuggestions(suggestions, [])).toHaveLength(2);
	});

	it("returns an empty feed when every suggestion is a card", () => {
		const weaknessBacked = suggestions.filter(
			(s) => s.id !== "info:first-games",
		);
		expect(toUncoveredSuggestions(weaknessBacked, weaknesses)).toEqual([]);
	});
});
