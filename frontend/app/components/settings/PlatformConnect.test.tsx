import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useAccountStore } from "@/app/store/accountStore";
import { PlatformConnect } from "./PlatformConnect";

const mocks = vi.hoisted(() => ({
	listAccounts: vi.fn(),
	unlinkAccount: vi.fn(),
}));

vi.mock("@/app/lib/api", () => ({
	api: {
		listAccounts: mocks.listAccounts,
		unlinkAccount: mocks.unlinkAccount,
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
		mocks.unlinkAccount.mockReset();
		mocks.listAccounts.mockResolvedValue([SERVER_ACCOUNT]);
		mocks.unlinkAccount.mockResolvedValue({ deleted: true, gamesDeleted: 3 });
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
});
