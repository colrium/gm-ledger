import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useAccountStore } from "@/app/store/accountStore";
import ProgressPage from "./page";

const mocks = vi.hoisted(() => ({
	coaching: vi.fn(),
	dashboard: vi.fn(),
	timeline: vi.fn(),
	summary: vi.fn(),
	loadGoals: vi.fn(),
}));

vi.mock("@/app/lib/progressApi", () => ({
	progressApi: {
		coaching: mocks.coaching,
		dashboard: mocks.dashboard,
		timeline: mocks.timeline,
		summary: mocks.summary,
	},
}));

// The goals store is its own server slice: the page refresh must not touch it.
vi.mock("@/app/store/goalsStore", () => ({
	useGoalsStore: (selector: (state: Record<string, unknown>) => unknown) =>
		selector({
			goals: [],
			loading: false,
			error: null,
			load: mocks.loadGoals,
			addGoal: vi.fn(),
			removeGoal: vi.fn(),
			completeGoal: vi.fn(),
		}),
}));

// The drill card reads its own endpoints; this page only owns the refresh.
vi.mock("@/app/components/progress/PuzzleDrillCard", () => ({
	PuzzleDrillCard: () => null,
}));

// The charts pull in recharts; the refresh behaviour is what this tests.
vi.mock("next/dynamic", () => ({
	default: () => () => null,
}));

const EMPTY_REPORT = {
	gamesAnalyzed: 0,
	blunderSquares: [],
	phaseProfile: [],
	openings: [],
	accuracy: { games: 0, average: null },
	timeTrouble: {
		games: 0,
		lossesOnTime: 0,
		shareOfLosses: null,
		sampleGameIds: [],
	},
};

const DASHBOARD = {
	generatedAt: "2026-12-03T10:00:00.000Z",
	games: 0,
	ratingByTimeClass: [],
	accuracyByPhase: [],
	clock: {
		gamesWithClock: 0,
		moves: 0,
		averageSecondsPerMove: null,
		averageSecondsLeft: null,
		lossesOnTime: 0,
		shareOfLosses: null,
		byPhase: [],
	},
	hours: [],
	bestHour: null,
	openings: [],
	puzzle: { rating: 1200, solved: 0, trend: [] },
	swings: [],
	plan: { day: "Rest", reviewDue: 0, items: [] },
};

describe("ProgressPage", () => {
	beforeEach(() => {
		mocks.coaching.mockReset();
		mocks.dashboard.mockReset();
		mocks.timeline.mockReset();
		mocks.summary.mockReset();
		mocks.loadGoals.mockReset();
		mocks.coaching.mockResolvedValue({
			patterns: EMPTY_REPORT,
			weaknesses: [],
			suggestions: [],
		});
		mocks.dashboard.mockResolvedValue(DASHBOARD);
		mocks.timeline.mockResolvedValue([]);
		mocks.summary.mockResolvedValue(null);
		useAccountStore.setState({
			userId: "user-1",
			accountsOwner: "user-1",
			accounts: [
				{ platform: "CHESS_COM", username: "club-player", accountId: "acc-1" },
			],
			timezone: null,
		});
	});

	it("shows the real figures once a development remount re-runs the read", async () => {
		// React dev mounts every effect twice: run, cleanup, run again. The first
		// read is cancelled, so the second one has to be the one that lands.
		mocks.timeline.mockResolvedValue([
			{
				date: "2026-12-01",
				rating: 1512,
				averageAccuracy: 81.6,
				blunderRate: 4.2,
				winRate: 57,
				gamesPlayed: 4,
			},
		]);
		mocks.summary.mockResolvedValue({
			gamesPlayed: 4,
			averageAccuracy: 81.6,
			winRate: 57,
		});

		render(
			<StrictMode>
				<ProgressPage />
			</StrictMode>,
		);

		await waitFor(() =>
			expect(
				screen.queryByText(/Synthetic figures shown for layout only/),
			).toBeNull(),
		);
		expect(screen.getByText("81.6%")).toBeVisible();
	});

	it("re-reads the coaching payload and the dashboard on Refresh", async () => {
		const user = userEvent.setup();

		render(<ProgressPage />);
		await waitFor(() =>
			expect(mocks.coaching).toHaveBeenCalledWith("user-1"),
		);
		await waitFor(() =>
			expect(mocks.dashboard).toHaveBeenCalledWith("user-1"),
		);

		await user.click(screen.getByRole("button", { name: "Refresh" }));

		await waitFor(() =>
			expect(mocks.coaching).toHaveBeenCalledTimes(2),
		);
		await waitFor(() =>
			expect(mocks.dashboard).toHaveBeenCalledTimes(2),
		);
		// Progress is not goals: the refresh leaves that store alone.
		expect(mocks.loadGoals).toHaveBeenCalledTimes(1);
	});

	it("shows both failures and retries them from their own buttons", async () => {
		mocks.coaching.mockResolvedValue(null);
		mocks.dashboard.mockResolvedValue(null);
		const user = userEvent.setup();

		render(<ProgressPage />);

		expect(
			await screen.findByText(/Coaching data could not be loaded/),
		).toBeInTheDocument();
		expect(
			await screen.findByText(/Dashboard insights could not be loaded/),
		).toBeInTheDocument();
		expect(mocks.coaching).toHaveBeenCalledTimes(1);
		expect(mocks.dashboard).toHaveBeenCalledTimes(1);

		const retries = screen.getAllByRole("button", { name: "Retry" });
		expect(retries).toHaveLength(2);
		await user.click(retries[0]);

		// One action re-reads both reads, not just the panel that failed.
		await waitFor(() =>
			expect(mocks.coaching).toHaveBeenCalledTimes(2),
		);
		await waitFor(() =>
			expect(mocks.dashboard).toHaveBeenCalledTimes(2),
		);
	});
});
