import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RepertoireReport } from "./RepertoireReport";

const mocks = vi.hoisted(() => ({
	report: vi.fn(),
	build: vi.fn(),
}));

vi.mock("@/app/lib/repertoireApi", () => {
	class RepertoireApiError extends Error {
		readonly status?: number;
		constructor(message: string, status?: number) {
			super(message);
			this.name = "RepertoireApiError";
			this.status = status;
		}
	}
	return {
		RepertoireApiError,
		repertoireApi: { report: mocks.report, build: mocks.build },
	};
});

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const REPORT = {
	games: 12,
	analyzed: 8,
	colors: [
		{ color: "w" as const, games: 6 },
		{ color: "b" as const, games: 6 },
	],
	nodes: [
		{
			color: "w" as const,
			fen: START,
			san: "e4",
			games: 6,
			wins: 3,
			draws: 0,
			losses: 3,
			winRate: 50,
			avgEvalAtPly12: 0.25,
		},
	],
	deviations: [
		{
			color: "w" as const,
			fen: START,
			playedSan: "a3",
			games: 3,
			avgCentipawnLoss: 120,
			sampleGameIds: ["g1"],
			replacement: "g1f3",
			replacementSan: "Nf3",
			source: "engine" as const,
		},
	],
	trained: [],
	built: false,
};

describe("RepertoireReport", () => {
	beforeEach(() => {
		mocks.report.mockReset();
		mocks.build.mockReset();
		mocks.report.mockResolvedValue(REPORT);
	});

	it("renders repeated deviations with the replacement and a training link", async () => {
		render(<RepertoireReport />);

		expect(await screen.findByText(/in 3 games/)).toBeInTheDocument();
		expect(screen.getByText("Nf3")).toBeInTheDocument();
		expect(screen.getByText(/Engine replacement/)).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: /Train it in review/ }),
		).toHaveAttribute("href", "/review");
		expect(
			screen.getByRole("link", { name: /Open a game that shows it/ }),
		).toHaveAttribute("href", "/analyze?gameId=g1");
	});

	it("builds once per click and reports what it stored", async () => {
		const user = userEvent.setup();
		mocks.build.mockResolvedValue({
			games: 12,
			analyzed: 8,
			deviations: 1,
			nodes: 1,
			cards: 2,
		});

		render(<RepertoireReport />);
		await screen.findByText(/in 3 games/);

		await user.click(screen.getByRole("button", { name: "Build repertoire" }));

		expect(
			await screen.findByText(/2 new review card\(s\)/),
		).toBeInTheDocument();
		expect(mocks.build).toHaveBeenCalledTimes(1);
	});

	it("explains an empty archive instead of showing an empty report", async () => {
		mocks.report.mockResolvedValue({
			...REPORT,
			games: 0,
			analyzed: 0,
			colors: [],
			nodes: [],
			deviations: [],
		});

		render(<RepertoireReport />);

		expect(await screen.findByText("No games yet")).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "Connect an account" }),
		).toHaveAttribute("href", "/settings");
	});

	it("asks for an analysis when nothing has been analysed yet", async () => {
		mocks.report.mockResolvedValue({
			...REPORT,
			analyzed: 0,
			deviations: [],
		});

		render(<RepertoireReport />);

		await waitFor(() =>
			expect(
				screen.getByText(/Run an analysis first/),
			).toBeInTheDocument(),
		);
	});
});
