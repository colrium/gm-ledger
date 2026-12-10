import { describe, expect, it } from "vitest";
import { weeklyCardModel } from "./weeklyCard";
import type { WeeklyReport } from "./insightsApi";

const report: WeeklyReport = {
	from: "2026-12-04",
	to: "2026-12-10",
	games: 4,
	wins: 2,
	draws: 1,
	losses: 1,
	winRate: 66.7,
	averageAccuracy: 82.5,
	puzzlesSolved: 5,
	reviewPasses: 2,
	bookPasses: 1,
	endgameAttempts: 0,
	ratingStart: 1300,
	ratingEnd: 1312,
	ratingDelta: 12,
	streakDays: 3,
	bestGame: null,
	highlights: ["2W 1D 1L in 4 games", "82.5% average accuracy"],
};

describe("weeklyCardModel", () => {
	it("prints only the report's measured values", () => {
		const model = weeklyCardModel(report);
		expect(model.range).toBe("4 Dec to 10 Dec");
		expect(model.lines).toContainEqual({
			label: "Training reps",
			value: "8",
		});
		expect(model.lines).toContainEqual({
			label: "Rating",
			value: "1312 (+12)",
		});
		expect(model.highlights).toEqual(report.highlights);
	});

	it("says a missing measure is missing instead of inventing zero", () => {
		const model = weeklyCardModel({
			...report,
			winRate: null,
			averageAccuracy: null,
			ratingStart: null,
			ratingEnd: null,
			ratingDelta: null,
		});
		expect(model.lines).toContainEqual({
			label: "Win rate",
			value: "no decisive games",
		});
		expect(model.lines).toContainEqual({
			label: "Average accuracy",
			value: "not measured",
		});
		expect(model.lines).toContainEqual({
			label: "Rating",
			value: "no reading",
		});
	});
});
