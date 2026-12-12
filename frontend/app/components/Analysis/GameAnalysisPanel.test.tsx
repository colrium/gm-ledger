import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAnalysisStore } from "@/app/store/analysisStore";
import { GameAnalysisPanel } from "./GameAnalysisPanel";

vi.mock("@/app/lib/analysisApi", () => ({
	cancelAnalysis: vi.fn(),
	fetchStoredAnalysis: vi.fn(),
	requestAnalysis: vi.fn(),
}));

vi.mock("@/app/utils/socket", () => ({
	ensureSocket: () => ({
		connected: false,
		on: vi.fn(),
		off: vi.fn(),
		emit: vi.fn(),
	}),
}));

const completed = {
	status: "COMPLETED" as const,
	depth: 16,
	accuracyWhite: 91.2,
	accuracyBlack: 70.5,
	blunderCount: 1,
	mistakeCount: 2,
	inaccuracyCount: 3,
	completedAt: "2026-12-12T00:00:00.000Z",
};

beforeEach(() => {
	useAnalysisStore.setState({
		sourceGameId: "game-1",
		analysis: null,
		analysisLoading: false,
		analysisError: null,
	});
});

describe("GameAnalysisPanel ratings", () => {
	it("shows the estimated rating per colour with its caption", () => {
		useAnalysisStore.setState({
			analysis: { ...completed, ratingWhite: 2140, ratingBlack: 1680 },
		});

		render(<GameAnalysisPanel />);

		expect(screen.getByText("White rating (est.)")).toBeInTheDocument();
		expect(screen.getByText("Black rating (est.)")).toBeInTheDocument();
		expect(screen.getByText("2140")).toBeInTheDocument();
		expect(screen.getByText("1680")).toBeInTheDocument();
		expect(screen.getByText(/not a platform rating/)).toBeInTheDocument();
		expect(screen.getByText("91.2%")).toBeInTheDocument();
	});

	it("shows Not available for a rating the run could not estimate", () => {
		useAnalysisStore.setState({
			analysis: { ...completed, ratingWhite: null, ratingBlack: null },
		});

		render(<GameAnalysisPanel />);

		expect(screen.getByText("White rating (est.)")).toBeInTheDocument();
		expect(screen.getAllByText("Not available")).toHaveLength(2);
	});

	it("shows no ratings before a run completes", () => {
		render(<GameAnalysisPanel />);

		expect(screen.queryByText("White rating (est.)")).toBeNull();
		expect(screen.getByRole("button", { name: /run analysis/i })).toBeInTheDocument();
	});
});
