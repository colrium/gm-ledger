import type { PlatformAccountSummary } from "@/app/lib/api";
import type { LinkedAccount } from "@/app/store/accountStore";

/**
 * Server account rows → the store's cached shape. Shared by Settings and the
 * library: a fresh browser has an empty localStorage cache, so both pages read
 * the links from the server and describe them the same way.
 */
export const toLinkedAccounts = (
	rows: PlatformAccountSummary[],
): LinkedAccount[] =>
	rows.map((r) => ({
		platform: r.platform,
		username: r.username,
		accountId: r.id,
		...(r.lastSyncAt ? { lastSyncedAt: r.lastSyncAt } : {}),
		gameCount: r.gameCount,
		hasToken: Boolean(r.hasToken),
	}));
