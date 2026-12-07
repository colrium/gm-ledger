import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import type { GameSummary } from "@/app/lib/api";
import { AccuracyStrip, ownAccuracies } from "./AccuracyStrip";

const game = (overrides: Partial<GameSummary> = {}): GameSummary => ({
	id: "g",
	platform: "CHESS_COM",
	externalId: "g",
	whiteUsername: "me",
	blackUsername: "them",
	playedAt: "2026-12-01T00:00:00.000Z",
	analysisStatus: "COMPLETED",
	accuracyWhite: 80,
	accuracyBlack: 70,
	...overrides,
});

describe("ownAccuracies", () => {
	it("takes the signed-in side of each analysed game", () => {
		const values = ownAccuracies(
			[
				game({ id: "a", accuracyWhite: 80 }),
				game({
					id: "b",
					whiteUsername: "them",
					blackUsername: "me",
					accuracyBlack: 90,
				}),
				game({
					id: "c",
					whiteUsername: "other",
					blackUsername: "someone",
					accuracyWhite: 50,
				}),
				game({ id: "d", analysisStatus: "PENDING" }),
			],
			["Me"],
		);

		expect(values).toEqual([80, 90]);
	});
});

describe("AccuracyStrip", () => {
	it("summarises the analysed games on the page", () => {
		render(
			<AccuracyStrip
				games={[
					game({ id: "a", accuracyWhite: 80 }),
					game({
						id: "b",
						playedAt: "2026-12-02T00:00:00.000Z",
						accuracyWhite: 90,
					}),
				]}
				usernames={["me"]}
			/>,
		);

		expect(screen.getByText(/Your accuracy/)).toBeInTheDocument();
		expect(screen.getByText("85%")).toBeInTheDocument();
		expect(screen.getByRole("img")).toHaveAccessibleName(/80% to 90%/);
	});

	it("stays out of the way when the page has less than two games", () => {
		render(
			<AccuracyStrip games={[game({ accuracyWhite: 80 })]} usernames={["me"]} />,
		);

		expect(screen.queryByText(/Your accuracy/)).toBeNull();
	});
});
