import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlatformAccountSummary } from "./api";
import { describeResync, resyncAccounts } from "./accountSync";
import { useAccountStore } from "@/app/store/accountStore";

const mocks = vi.hoisted(() => ({
	listAccounts: vi.fn(),
	syncGames: vi.fn(),
}));

vi.mock("@/app/lib/api", () => ({
	api: {
		listAccounts: mocks.listAccounts,
		syncGames: mocks.syncGames,
	},
}));

const ROWS: PlatformAccountSummary[] = [
	{
		id: "a1",
		platform: "CHESS_COM",
		username: "anna",
		lastSyncAt: null,
		createdAt: "2026-01-01T00:00:00.000Z",
		gameCount: 12,
	},
	{
		id: "a2",
		platform: "LICHESS",
		username: "bob",
		lastSyncAt: null,
		createdAt: "2026-01-01T00:00:00.000Z",
		gameCount: 4,
	},
];

describe("resyncAccounts", () => {
	beforeEach(() => {
		mocks.listAccounts.mockReset();
		mocks.syncGames.mockReset();
		useAccountStore.setState({
			userId: "u1",
			accountsOwner: "u1",
			accounts: [],
		});
	});

	it("continues after one account fails and refreshes the cache", async () => {
		mocks.listAccounts
			.mockResolvedValueOnce(ROWS)
			.mockResolvedValueOnce(ROWS);
		mocks.syncGames
			.mockRejectedValueOnce(new Error("rate limited"))
			.mockResolvedValueOnce({ imported: 3, skipped: 4 });

		const summary = await resyncAccounts("u1");

		expect(mocks.syncGames).toHaveBeenNthCalledWith(
			1,
			"u1",
			"CHESS_COM",
			"anna",
		);
		expect(mocks.syncGames).toHaveBeenNthCalledWith(2, "u1", "LICHESS", "bob");
		expect(summary).toMatchObject({
			accounts: 2,
			imported: 3,
			skipped: 4,
		});
		expect(summary.failed).toHaveLength(1);
		expect(summary.failed[0]).toMatchObject({
			username: "anna",
			message: "rate limited",
		});
		expect(useAccountStore.getState().accounts).toHaveLength(2);
		expect(describeResync(summary)).toContain("Resynced 1 of 2 accounts");
		expect(describeResync(summary)).toContain("3 new games");
		expect(describeResync(summary)).toContain("Failed: anna");
	});

	it("says so when there is nothing linked", async () => {
		mocks.listAccounts.mockResolvedValueOnce([]);
		const summary = await resyncAccounts("u1");
		expect(summary.accounts).toBe(0);
		expect(mocks.syncGames).not.toHaveBeenCalled();
		expect(describeResync(summary)).toBe("No connected accounts to resync.");
	});
});
