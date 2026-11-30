import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { GameSummary } from "@/app/lib/api";
import { useAccountStore } from "@/app/store/accountStore";
import { GameLibrary } from "./GameLibrary";

const mocks = vi.hoisted(() => ({
	listGamesPage: vi.fn(),
	listAccounts: vi.fn(),
}));

vi.mock("@/app/lib/api", () => ({
	api: {
		listGamesPage: mocks.listGamesPage,
		listAccounts: mocks.listAccounts,
	},
}));

vi.mock("@/app/lib/analysisApi", () => ({
	startBatchAnalysis: vi.fn().mockResolvedValue({ queued: 0 }),
}));

function games(count: number, prefix: string): GameSummary[] {
	return Array.from({ length: count }, (_, i) => ({
		id: `${prefix}-${i}`,
		platform: "LICHESS",
		externalId: `${prefix}-${i}`,
		timeClass: "BLITZ",
		whiteUsername: "anna",
		blackUsername: `opponent-${i}`,
		result: "WIN",
		endReason: "resignation",
		openingName: "Sicilian Defence",
		playedAt: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(),
		hasAnalysis: false,
		analysisStatus: null,
	}));
}

async function settle() {
	await waitFor(() => expect(mocks.listGamesPage).toHaveBeenCalled());
}

describe("GameLibrary", () => {
	beforeEach(() => {
		mocks.listGamesPage.mockReset();
		mocks.listAccounts.mockReset();
		useAccountStore.setState({
			userId: "user-1",
			accountsOwner: "user-1",
			accounts: [
				{ platform: "LICHESS", username: "anna", accountId: "acc-1" },
			],
		});
	});

	it("loads exactly one 20-row page on mount", async () => {
		mocks.listGamesPage.mockResolvedValue({
			data: games(20, "g"),
			nextCursor: "cursor-2",
		});

		render(<GameLibrary />);
		await settle();

		expect(mocks.listGamesPage).toHaveBeenCalledTimes(1);
		expect(mocks.listGamesPage).toHaveBeenCalledWith(
			expect.objectContaining({ take: 20, cursor: null }),
		);
		expect(await screen.findByText("Page 1")).toBeInTheDocument();
		// The archive is not walked: one request, not one per cursor page.
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(mocks.listGamesPage).toHaveBeenCalledTimes(1);
	}, 15000);

	it("sends one cursor request when the page changes", async () => {
		const user = userEvent.setup();
		mocks.listGamesPage
			.mockResolvedValueOnce({ data: games(20, "a"), nextCursor: "cursor-2" })
			.mockResolvedValueOnce({ data: games(5, "b"), nextCursor: null });

		render(<GameLibrary />);
		await settle();
		await screen.findByText("Page 1");

		await user.click(screen.getByRole("button", { name: /next/i }));

		await waitFor(() =>
			expect(mocks.listGamesPage).toHaveBeenCalledTimes(2),
		);
		expect(mocks.listGamesPage).toHaveBeenLastCalledWith(
			expect.objectContaining({ cursor: "cursor-2", take: 20 }),
		);
		expect(await screen.findByText("Page 2")).toBeInTheDocument();
	}, 15000);

	it("resets to page one when a server-side filter changes", async () => {
		const user = userEvent.setup();
		mocks.listGamesPage
			.mockResolvedValueOnce({ data: games(20, "a"), nextCursor: "cursor-2" })
			.mockResolvedValueOnce({ data: games(20, "b"), nextCursor: "cursor-3" })
			.mockResolvedValueOnce({ data: games(2, "c"), nextCursor: null });

		render(<GameLibrary />);
		await settle();
		await screen.findByText("Page 1");
		await user.click(screen.getByRole("button", { name: /next/i }));
		await screen.findByText("Page 2");

		await user.selectOptions(
			screen.getByLabelText("Filter by platform"),
			"CHESS_COM",
		);

		await waitFor(() =>
			expect(mocks.listGamesPage).toHaveBeenCalledTimes(3),
		);
		expect(mocks.listGamesPage).toHaveBeenLastCalledWith(
			expect.objectContaining({
				cursor: null,
				platform: "CHESS_COM",
			}),
		);
		expect(await screen.findByText("Page 1")).toBeInTheDocument();
	}, 15000);

	it("keeps the signed-out library on labelled sample data", async () => {
		useAccountStore.setState({
			userId: null,
			accountsOwner: null,
			accounts: [],
		});

		render(<GameLibrary />);

		expect(
			screen.getByText("Sign in to see your games"),
		).toBeInTheDocument();
		expect(
			screen.getByText(/Synthetic games shown for layout only/),
		).toBeInTheDocument();
		expect(mocks.listGamesPage).not.toHaveBeenCalled();
	});
});