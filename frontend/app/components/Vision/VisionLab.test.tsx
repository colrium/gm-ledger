import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { VisionLab } from "./VisionLab";

vi.mock("@/app/lib/visionApi", () => ({
	visionApi: {
		stats: vi.fn(),
		storeResult: vi.fn(),
		blindfoldNext: vi.fn(),
		blindfoldAttempt: vi.fn(),
		history: vi.fn(),
	},
}));

import { visionApi } from "@/app/lib/visionApi";

const levelState = (drill: string, level: number) => ({
	drill,
	level,
	recommendedLevel: level,
	nextLevel: level < 5 ? level + 1 : null,
	passAccuracyPercent: 90,
	demoteAccuracyPercent: 60,
	runsNeeded: 3,
	minTotalAttempts: 30,
	rule: `Pass level ${level} with 90% over your last three runs.`,
});

const statsPayload = {
	drills: ["COORDINATES", "KNIGHT_PATH", "SQUARE_COLOR", "DIAGONALS", "ATTACK_MAP", "BLINDFOLD"].map(
		(drill, index) => ({
			drill,
			bestScore: index === 0 ? 18 : null,
			runs: index === 0 ? 2 : 0,
			lastTen: [],
			accuracyTrend: [],
			levelState: levelState(drill, index === 0 ? 3 : 1),
		}),
	),
};

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(visionApi.stats).mockResolvedValue(statsPayload as never);
});

describe("VisionLab (M66)", () => {
	it("lists drills with the level and best score the server decided", async () => {
		render(<VisionLab />);
		expect(
			await screen.findByRole("button", { name: /Start Coordinates/i }),
		).toBeInTheDocument();
		expect(screen.getAllByText("Level 3").length).toBeGreaterThan(0);
		expect(screen.getByText("Best 18")).toBeInTheDocument();
		// The honest rule text comes from the server payload.
		expect(screen.getAllByText(/Pass level 3 with 90%/).length).toBeGreaterThan(0);
	});

	it("saves a coordinates run and shows the server level after saving", async () => {
		const user = userEvent.setup();
		vi.mocked(visionApi.storeResult).mockResolvedValue({
			result: {
				id: "r1",
				userId: "u1",
				drill: "COORDINATES",
				level: 1,
				mode: "TIMED",
				attempts: 1,
				correct: 1,
				score: 1,
				durationMs: 1000,
				details: null,
				createdAt: new Date().toISOString(),
				accuracy: 100,
			},
			levelState: levelState("COORDINATES", 2),
		} as never);
		render(<VisionLab />);
		await user.click(
			await screen.findByRole("button", { name: /Start Coordinates/i }),
		);
		const target = await screen.findByText(/^Find [a-h][1-8]$/);
		const square = target.textContent?.replace("Find ", "") ?? "e4";
		await user.click(
			screen.getByRole("button", { name: new RegExp(`Square ${square}`) }),
		);
		await user.click(screen.getByRole("button", { name: "Finish run" }));
		expect(await screen.findByText("Saved. Pass level 2 with 90% over your last three runs.")).toBeInTheDocument();
		expect(visionApi.storeResult).toHaveBeenCalledWith(
			expect.objectContaining({ drill: "COORDINATES", attempts: 1, correct: 1 }),
		);
	});

	it("marks the result not saved and retries the same payload", async () => {
		const user = userEvent.setup();
		vi.mocked(visionApi.storeResult)
			.mockRejectedValueOnce(new Error("Could not reach the backend: is it running?"))
			.mockResolvedValueOnce({
				result: {
					id: "r2",
					userId: "u1",
					drill: "COORDINATES",
					level: 1,
					mode: "TIMED",
					attempts: 1,
					correct: 1,
					score: 1,
					durationMs: 1000,
					details: null,
					createdAt: new Date().toISOString(),
					accuracy: 100,
				},
				levelState: levelState("COORDINATES", 1),
			} as never);
		render(<VisionLab />);
		await user.click(
			await screen.findByRole("button", { name: /Start Coordinates/i }),
		);
		const target = await screen.findByText(/^Find [a-h][1-8]$/);
		const square = target.textContent?.replace("Find ", "") ?? "e4";
		await user.click(
			screen.getByRole("button", { name: new RegExp(`Square ${square}`) }),
		);
		await user.click(screen.getByRole("button", { name: "Finish run" }));
		expect(await screen.findByText(/Not saved/)).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Retry save" }));
		await waitFor(() =>
			expect(screen.getByText(/Saved\. Pass level 1/)).toBeInTheDocument(),
		);
		expect(visionApi.storeResult).toHaveBeenCalledTimes(2);
	});

	it("runs a blindfold round and renders the diff", async () => {
		const user = userEvent.setup();
		const fen = "4k3/8/8/3q4/8/5N2/8/4K2R w - - 0 1";
		vi.mocked(visionApi.blindfoldNext).mockResolvedValue({
			token: "tok",
			fen,
			showMs: 20,
			source: "Your game: Test vs Rival",
			level: 1,
			pieceCount: 3,
		} as never);
		vi.mocked(visionApi.blindfoldAttempt).mockResolvedValue({
			result: {
				id: "r3",
				userId: "u1",
				drill: "BLINDFOLD",
				level: 1,
				mode: "UNTIMED",
				attempts: 5,
				correct: 3,
				score: 3,
				durationMs: 5000,
				details: null,
				createdAt: new Date().toISOString(),
				accuracy: 60,
			},
			levelState: levelState("BLINDFOLD", 1),
			diff: {
				correct: [
					{ square: "e8", color: "b", type: "k" },
					{ square: "e1", color: "w", type: "k" },
					{ square: "d5", color: "b", type: "q" },
				],
				missing: [
					{ square: "f3", color: "w", type: "n" },
					{ square: "h1", color: "w", type: "r" },
				],
				extra: [{ square: "a1", color: "w", type: "r" }],
				total: 5,
			},
		} as never);
		render(<VisionLab />);
		await user.click(
			await screen.findByRole("button", { name: /Start Blindfold/i }),
		);
		// Memorise phase flips to recall almost immediately at 20ms.
		expect(await screen.findByText(/Rebuild the position/)).toBeInTheDocument();
		await user.click(
			screen.getByRole("button", { name: /Black q, 1 left/ }),
		);
		await user.click(screen.getByRole("button", { name: /Square d5/ }));
		await user.click(screen.getByRole("button", { name: "Submit recall" }));
		expect(await screen.findByText("Blindfold diff")).toBeInTheDocument();
		expect(screen.getByText(/3 correct, 2 missing, 1 extra/)).toBeInTheDocument();
		expect(visionApi.blindfoldAttempt).toHaveBeenCalledWith(
			expect.objectContaining({
				token: "tok",
				placements: [{ square: "d5", color: "b", type: "q" }],
			}),
		);
	});
});
