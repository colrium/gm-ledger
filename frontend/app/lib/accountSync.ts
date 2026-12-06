import { api, type PlatformName } from "@/app/lib/api";
import { toLinkedAccounts } from "@/app/lib/linkedAccounts";
import { useAccountStore } from "@/app/store/accountStore";

export interface ResyncFailure {
	platform: PlatformName;
	username: string;
	message: string;
}

export interface ResyncSummary {
	/** Accounts the server returned for the user. */
	accounts: number;
	imported: number;
	skipped: number;
	failed: ResyncFailure[];
}

/**
 * Sync every linked account, one at a time. Reading the accounts from the
 * server (not the localStorage cache) makes this correct on a fresh browser and
 * picks up links added on another device. One failing platform does not stop
 * the rest; the caller gets a summary to show.
 */
export async function resyncAccounts(userId: string): Promise<ResyncSummary> {
	const rows = await api.listAccounts(userId);
	const summary: ResyncSummary = {
		accounts: rows.length,
		imported: 0,
		skipped: 0,
		failed: [],
	};
	const { markSynced, setAccounts } = useAccountStore.getState();

	for (const row of rows) {
		try {
			const result = await api.syncGames(userId, row.platform, row.username);
			summary.imported += result.imported;
			summary.skipped += result.skipped;
			markSynced(row.platform, row.username);
		} catch (err) {
			summary.failed.push({
				platform: row.platform,
				username: row.username,
				message: err instanceof Error ? err.message : "Sync failed",
			});
		}
	}

	if (rows.length > 0) {
		try {
			// The server owns sync time and game count. If this refresh fails,
			// markSynced above still keeps the timestamps moving.
			setAccounts(toLinkedAccounts(await api.listAccounts(userId)));
		} catch {
			/* keep the local timestamps from the successful syncs */
		}
	}

	return summary;
}

/** One sentence for the library status line. */
export function describeResync(summary: ResyncSummary): string {
	if (summary.accounts === 0) return "No connected accounts to resync.";
	const synced = summary.accounts - summary.failed.length;
	const games = `${summary.imported} new game${summary.imported === 1 ? "" : "s"}, ${summary.skipped} already stored`;
	const base = `Resynced ${synced} of ${summary.accounts} account${summary.accounts === 1 ? "" : "s"}: ${games}.`;
	if (summary.failed.length === 0) return base;
	const names = summary.failed.map((f) => f.username).join(", ");
	return `${base} Failed: ${names}.`;
}
