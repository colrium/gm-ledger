import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useAccountStore } from "@/app/store/accountStore";
import { PlatformConnect } from "./PlatformConnect";

const mocks = vi.hoisted(() => ({
	listAccounts: vi.fn(),
	listBotArchives: vi.fn(),
	unlinkAccount: vi.fn(),
	setPlatformToken: vi.fn(),
	clearPlatformToken: vi.fn(),
}));

vi.mock("@/app/lib/api", () => ({
	api: {
		listAccounts: mocks.listAccounts,
		listBotArchives: mocks.listBotArchives,
		unlinkAccount: mocks.unlinkAccount,
		setPlatformToken: mocks.setPlatformToken,
		clearPlatformToken: mocks.clearPlatformToken,
	},
}));

const SERVER_ACCOUNT = {
	id: "acc-1",
	platform: "CHESS_COM" as const,
	username: "bob",
	lastSyncAt: null,
	createdAt: "2026-11-01T00:00:00.000Z",
	gameCount: 3,
};

describe("PlatformConnect", () => {
	beforeEach(() => {
		mocks.listAccounts.mockReset();
		mocks.listBotArchives.mockReset();
		mocks.unlinkAccount.mockReset();
		mocks.setPlatformToken.mockReset();
		mocks.clearPlatformToken.mockReset();
		mocks.listAccounts.mockResolvedValue([SERVER_ACCOUNT]);
		mocks.listBotArchives.mockResolvedValue([]);
		mocks.unlinkAccount.mockResolvedValue({ deleted: true, gamesDeleted: 3 });
		mocks.setPlatformToken.mockResolvedValue({ id: "acc-1" });
		mocks.clearPlatformToken.mockResolvedValue({ id: "acc-1" });
		useAccountStore.setState({
			userId: "user-1",
			accountsOwner: "user-1",
			accounts: [],
		});
	});

	it("shows accounts that only exist on the server", async () => {
		render(<PlatformConnect />);

		expect(await screen.findByText("bob")).toBeInTheDocument();
		expect(mocks.listAccounts).toHaveBeenCalledWith("user-1");
		expect(screen.getByText(/3 games/)).toBeInTheDocument();
	});

	it("lists bot archives apart from the linked accounts", async () => {
		mocks.listBotArchives.mockResolvedValue([
			{
				id: "acc-bot",
				platform: "CHESS_COM",
				username: "rival",
				gameCount: 5,
				shared: false,
			},
		]);
		render(<PlatformConnect />);

		expect(await screen.findByText("Bot archives")).toBeInTheDocument();
		expect(screen.getByText("rival")).toBeInTheDocument();
		expect(screen.getByText(/never appear in\s+the library/i)).toBeInTheDocument();
		// The archive is not one of the linked accounts.
		expect(
			screen.queryByRole("button", { name: "Disconnect rival" }),
		).not.toBeInTheDocument();
	});

	it("unlinks on the server and reports the games removed", async () => {
		const user = userEvent.setup();
		render(<PlatformConnect />);
		await screen.findByText("bob");

		await user.click(screen.getByRole("button", { name: "Disconnect bob" }));
		await user.click(screen.getByRole("button", { name: /Remove/ }));

		await waitFor(() =>
			expect(mocks.unlinkAccount).toHaveBeenCalledWith("user-1", "acc-1"),
		);
		expect(await screen.findByText(/3 imported games removed/)).toBeInTheDocument();
		expect(screen.queryByText("bob")).not.toBeInTheDocument();
		expect(useAccountStore.getState().accounts).toEqual([]);
	});

	it("stores a Lichess token from the account row", async () => {
		const user = userEvent.setup();
		mocks.listAccounts.mockResolvedValue([
			{ ...SERVER_ACCOUNT, platform: "LICHESS", hasToken: false },
		]);
		render(<PlatformConnect />);
		await screen.findByText("bob");

		await user.type(
			screen.getByLabelText("Lichess token"),
			"lip_abcdefgh",
		);
		await user.click(screen.getByRole("button", { name: "Save token" }));

		await waitFor(() =>
			expect(mocks.setPlatformToken).toHaveBeenCalledWith(
				"user-1",
				"LICHESS",
				"bob",
				"lip_abcdefgh",
			),
		);
		expect(await screen.findByText(/token saved/i)).toBeInTheDocument();
	});

	it("offers removal when the server reports a stored token", async () => {
		const user = userEvent.setup();
		mocks.listAccounts.mockResolvedValue([
			{ ...SERVER_ACCOUNT, platform: "LICHESS", hasToken: true },
		]);
		render(<PlatformConnect />);
		await screen.findByText("bob");

		expect(
			screen.getByText(/Private-game token saved/i),
		).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Remove token" }));

		await waitFor(() =>
			expect(mocks.clearPlatformToken).toHaveBeenCalledWith(
				"user-1",
				"LICHESS",
				"bob",
			),
		);
	});
});
