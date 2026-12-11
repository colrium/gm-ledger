import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAccountStore } from "@/app/store/accountStore";
import { progressApi, type DashboardReport } from "@/app/lib/progressApi";
import { DashboardInsights } from "./DashboardInsights";

vi.mock("@/app/lib/progressApi", () => ({
	progressApi: { dashboard: vi.fn() },
}));

const report: DashboardReport = {
	generatedAt: "2026-12-01T09:00:00.000Z",
	games: 12,
	ratingByTimeClass: [
		{
			timeClass: "BLITZ",
			games: 8,
			latestRating: 1520,
			averageRating: 1510,
			winRate: 62.5,
		},
		{
			timeClass: "RAPID",
			games: 4,
			latestRating: 1600,
			averageRating: 1590,
			winRate: 50,
		},
	],
	accuracyByPhase: [
		{ phase: "opening", moves: 40, avgCentipawnLoss: 18.2, blunderRate: 0, accuracy: 92.4 },
		{ phase: "middlegame", moves: 60, avgCentipawnLoss: 34.5, blunderRate: 3.3, accuracy: 84.1 },
		{ phase: "endgame", moves: 20, avgCentipawnLoss: 61, blunderRate: 10, accuracy: 71.2 },
	],
	clock: {
		gamesWithClock: 9,
		moves: 300,
		averageSecondsPerMove: 45,
		averageSecondsLeft: 200,
		lossesOnTime: 2,
		shareOfLosses: 40,
		byPhase: [
			{ phase: "opening", moves: 100, averageSecondsPerMove: 12, averageSecondsLeft: 280 },
			{ phase: "middlegame", moves: 150, averageSecondsPerMove: 48, averageSecondsLeft: 160 },
			{ phase: "endgame", moves: 50, averageSecondsPerMove: 70, averageSecondsLeft: 90 },
		],
	},
	hours: Array.from({ length: 24 }, (_, hour) => ({
		hour,
		games: hour === 9 ? 5 : 0,
		wins: hour === 9 ? 4 : 0,
		draws: 0,
		losses: hour === 9 ? 1 : 0,
		winRate: hour === 9 ? 80 : null,
		accuracy: hour === 9 ? 81.5 : null,
	})),
	bestHour: { hour: 9, winRate: 80, games: 5 },
	openings: [
		{
			name: "Italian Game",
			games: 4,
			wins: 3,
			draws: 0,
			losses: 1,
			winRate: 75,
			avgAccuracy: 86.2,
			sampleGameIds: ["game_1"],
		},
	],
	puzzle: {
		rating: 1232,
		solved: 2,
		trend: [
			{ date: "2026-11-01T10:00:00.000Z", rating: 1216 },
			{ date: "2026-11-04T10:00:00.000Z", rating: 1232 },
		],
	},
	swings: [
		{
			gameId: "game_1",
			playedAt: "2026-12-01T09:00:00.000Z",
			timeClass: "BLITZ",
			result: "LOSS",
			opening: "Italian Game",
			opponent: "rival",
			color: "w",
			accuracy: 78.4,
			swingPawns: 0.7,
			move: {
				ply: 0,
				san: "e4",
				classification: "MISTAKE",
				evalBefore: 0.2,
				evalAfter: -0.5,
				centipawnLoss: 70,
			},
		},
	],
	plan: {
		day: "2026-12-01",
		reviewDue: 3,
		items: [
			{
				kind: "review",
				title: "3 review cards due",
				detail: "Positions from your own games, scheduled by the review queue.",
				href: "/review",
			},
			{
				kind: "focus",
				title: "Endgames are costing you",
				detail: "Train endgames for 15 minutes.",
				href: "/puzzles?theme=endgame",
			},
		],
	},
};

function mockDashboard(payload: DashboardReport | null) {
	vi.mocked(progressApi.dashboard).mockResolvedValue(payload);
}

beforeEach(() => {
	vi.clearAllMocks();
	useAccountStore.setState({
		userId: "user-1",
		accountsOwner: "user-1",
		accounts: [],
	});
});

describe("DashboardInsights", () => {
	it("renders every panel from the one payload", async () => {
		mockDashboard(report);
		render(<DashboardInsights />);

		expect(await screen.findByText("Rating by time class")).toBeVisible();

		// Today's plan, with its working links.
		expect(screen.getByText("Today's training plan")).toBeVisible();
		expect(screen.getByText("3 review cards due")).toBeVisible();
		expect(
			screen.getByRole("link", { name: /3 review cards due/i }),
		).toHaveAttribute("href", "/review");
		expect(
			screen.getByRole("link", { name: /Endgames are costing you/i }),
		).toHaveAttribute("href", "/puzzles?theme=endgame");

		// Rating by class and phase accuracy.
		expect(screen.getByText("Blitz")).toBeVisible();
		expect(screen.getByText("1520")).toBeVisible();
		expect(screen.getByText("62.5%")).toBeVisible();
		expect(screen.getByText("84.1%")).toBeVisible();
		expect(screen.getByText(/60 moves, 34.5 cp average loss/)).toBeVisible();

		// Clock and time trouble.
		expect(screen.getByText("Losses on time")).toBeVisible();
		expect(screen.getByText("(40% of losses)")).toBeVisible();
		expect(screen.getByText(/Measured on 9 games with clock comments/)).toBeVisible();

		// Best hour and opening win rate.
		expect(
			screen.getByText("Best hour: 09:00 with 80% over 5 decisive games."),
		).toBeVisible();
		// Best hour strip: 24 columns, the best hour bar at its win rate height.
		const strip = screen.getByTestId("best-hours-strip");
		expect(strip.children).toHaveLength(24);
		const bestBar = strip.children[9]?.firstElementChild as HTMLElement;
		expect(bestBar.style.height).toBe("80%");
		expect(
			screen.getByRole("link", { name: /Italian Game/i }),
		).toHaveAttribute("href", "/analyze?gameId=game_1");
		expect(screen.getByText("3W 0D 1L")).toBeVisible();

		// Puzzle trend and recent swings.
		expect(screen.getByText(/2 solved · rating 1232/)).toBeVisible();
		expect(
			screen.getByRole("link", { name: /rival · e4/i }),
		).toHaveAttribute("href", "/analyze?gameId=game_1");
		expect(screen.getByText("0.7 pawn swing")).toBeVisible();
	});

	it("renders honest empty states for a new archive", async () => {
		mockDashboard({
			...report,
			games: 0,
			ratingByTimeClass: [],
			accuracyByPhase: [],
			clock: { ...report.clock, gamesWithClock: 0, moves: 0, lossesOnTime: 0, shareOfLosses: null },
			hours: report.hours.map((hour) => ({ ...hour, games: 0, winRate: null })),
			bestHour: null,
			openings: [],
			puzzle: { rating: 1200, solved: 0, trend: [] },
			swings: [],
			plan: {
				day: "2026-12-01",
				reviewDue: 0,
				items: [
					{
						kind: "analyze",
						title: "Analyse a recent game",
						detail:
							"One completed analysis fills the accuracy, swing and review panels.",
						href: "/library",
					},
				],
			},
		});
		render(<DashboardInsights />);

		expect(await screen.findByText("Analyse a recent game")).toBeVisible();
		expect(screen.getByText(/No rated games yet/)).toBeVisible();
		expect(screen.getByText(/No analysed moves yet/)).toBeVisible();
		expect(screen.getByText(/No clock data in the imported PGNs/)).toBeVisible();
		expect(screen.getByText(/No dated games yet/)).toBeVisible();
		expect(screen.getByText("No analysed openings yet.")).toBeVisible();
		expect(screen.getByText(/No completed analysis yet/)).toBeVisible();
	});

	it("stays out of the way when signed out", () => {
		useAccountStore.setState({ userId: null });
		mockDashboard(report);
		const { container } = render(<DashboardInsights />);
		expect(container).toBeEmptyDOMElement();
		expect(progressApi.dashboard).not.toHaveBeenCalled();
	});
});
