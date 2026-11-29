"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/app/components/icons";
import { api, type PlatformName } from "@/app/lib/api";
import {
	useAccountStore,
	useLinkedAccounts,
	type LinkedAccount,
} from "@/app/store/accountStore";
import {
	Button,
	Field,
	Input,
	Message,
	Panel,
	PanelBody,
	PanelHeader,
} from "@/app/components/ui";

const PLATFORMS: { id: PlatformName; label: string; hint: string }[] = [
	{ id: "CHESS_COM", label: "chess.com", hint: "Reads your public game archive by username." },
	{ id: "LICHESS", label: "Lichess", hint: "Reads your public game archive by username." },
];

/**
 * Connect a platform, then manage what is connected. Removing an account is a
 * destructive act, so it is the only control on its row and it carries the
 * danger treatment — it never sits beside a primary action.
 */
export function PlatformConnect() {
	const accounts = useLinkedAccounts();
	const { link, markSynced, remove, setAccounts, userId } = useAccountStore();
	const [username, setUsername] = useState("");
	const [platform, setPlatform] = useState<PlatformName>("CHESS_COM");
	const [busy, setBusy] = useState(false);
	const [pendingRemove, setPendingRemove] = useState<string | null>(null);
	const [message, setMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(
		null,
	);

	// The server is the source of truth for what is linked: a fresh browser has
	// an empty localStorage cache even when accounts already exist.
	const refresh = useCallback(async () => {
		if (!userId) return;
		try {
			const rows = await api.listAccounts(userId);
			setAccounts(
				rows.map((r) => ({
					platform: r.platform,
					username: r.username,
					accountId: r.id,
					...(r.lastSyncAt ? { lastSyncedAt: r.lastSyncAt } : {}),
					gameCount: r.gameCount,
				})),
			);
		} catch {
			/* offline: keep showing the cache so Settings still renders */
		}
	}, [userId, setAccounts]);

	useEffect(() => {
		void refresh();
	}, [refresh]);

	const connectAndSync = async () => {
		if (!userId) {
			setMessage({
				kind: "err",
				text: "Sign in from the top bar to link an account.",
			});
			return;
		}
		const trimmed = username.trim();
		if (trimmed.length < 2) {
			setMessage({ kind: "err", text: "Enter your platform username first." });
			return;
		}
		setBusy(true);
		setMessage(null);
		try {
			const linked = await api.linkAccount(userId, platform, trimmed);
			// Keep the backend account id: games created from the app (e.g. a
			// finished bot game) must be stored against a platform account.
			link({ platform, username: trimmed, accountId: linked.id });
			const result = await api.syncGames(userId, platform, trimmed);
			markSynced(platform, trimmed);
			setMessage({
				kind: "ok",
				text: `Imported ${result.imported} games (${result.skipped} already stored).`,
			});
			setUsername("");
		} catch (err) {
			setMessage({
				kind: "err",
				text: `${(err as Error).message}. Check the username, or try again once the backend is up.`,
			});
		} finally {
			setBusy(false);
		}
	};

	const disconnect = async (account: LinkedAccount) => {
		if (!userId) return;
		setBusy(true);
		setMessage(null);
		try {
			let gamesDeleted = 0;
			if (account.accountId) {
				const result = await api.unlinkAccount(userId, account.accountId);
				gamesDeleted = result.gamesDeleted;
			}
			remove(account.platform, account.username);
			setPendingRemove(null);
			setMessage({
				kind: "ok",
				text:
					gamesDeleted > 0
						? `${account.username} disconnected — ${gamesDeleted} imported games removed.`
						: `${account.username} disconnected.`,
			});
		} catch (err) {
			setMessage({ kind: "err", text: (err as Error).message });
		} finally {
			setBusy(false);
		}
	};

	const resync = async (p: PlatformName, u: string) => {
		if (!userId) return;
		setBusy(true);
		setMessage(null);
		try {
			const result = await api.syncGames(userId, p, u);
			markSynced(p, u);
			setMessage({
				kind: "ok",
				text: `${u}: imported ${result.imported}, skipped ${result.skipped}.`,
			});
		} catch (err) {
			setMessage({ kind: "err", text: (err as Error).message });
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="flex flex-col gap-4">
			<Panel>
				<PanelHeader>Connect a platform</PanelHeader>
				<PanelBody>
					<form
						className="flex flex-col gap-3"
						onSubmit={(e) => {
							e.preventDefault();
							void connectAndSync();
						}}
					>
						<div
							role="group"
							aria-label="Platform"
							className="flex overflow-hidden rounded-[3px] border border-seam"
						>
							{PLATFORMS.map((p, i) => {
								const active = platform === p.id;
								return (
									<button
										key={p.id}
										type="button"
										aria-pressed={active}
										onClick={() => setPlatform(p.id)}
										className={`h-8 px-3 text-sm font-medium transition-colors ${
											i > 0 ? "border-l border-seam" : ""
										} ${
											active
												? "bg-accent text-accent-ink"
												: "bg-raised text-muted hover:text-ink"
										}`}
									>
										{p.label}
									</button>
								);
							})}
						</div>

						<p className="text-xs text-dim">
							{PLATFORMS.find((p) => p.id === platform)?.hint}
						</p>

						<div className="flex flex-wrap items-end gap-2">
							<Field
								label="Username"
								htmlFor="platform-username"
								className="min-w-48 flex-1"
							>
								<Input
									id="platform-username"
									value={username}
									onChange={(e) => setUsername(e.target.value)}
									placeholder="your-username"
									autoComplete="off"
								/>
							</Field>
							<Button
								type="submit"
								variant="primary"
								disabled={busy || !userId}
							>
								<Icon name="link" size={14} />
								{busy ? "Syncing…" : "Connect and import"}
							</Button>
						</div>
						{!userId && (
							<p className="text-xs text-dim">
								Sign in from the top bar to link an account —
								imports are stored against your user.
							</p>
						)}
					</form>

					{message && (
						<Message kind={message.kind} className="mt-3">
							{message.text}
						</Message>
					)}
				</PanelBody>
			</Panel>

			{accounts.length > 0 && (
				<Panel>
					<PanelHeader>Linked accounts</PanelHeader>
					<PanelBody className="px-0 py-0">
						<ul className="divide-y divide-seam">
							{accounts.map((a) => (
								<li
									key={`${a.platform}:${a.username}`}
									className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
								>
									<div className="min-w-0">
										<p className="truncate text-sm font-medium text-ink">
											{a.username}
										</p>
										<p className="text-xs text-dim">
											{a.platform === "CHESS_COM" ? "chess.com" : "Lichess"}
											{a.lastSyncedAt
												? ` · synced ${new Date(a.lastSyncedAt).toLocaleDateString()}`
												: " · never synced"}
											{a.gameCount !== undefined
												? ` · ${a.gameCount} game${a.gameCount === 1 ? "" : "s"}`
												: ""}
										</p>
									</div>
									<div className="flex items-center gap-2">
										<Button
											size="sm"
											variant="secondary"
											disabled={busy}
											onClick={() => resync(a.platform, a.username)}
										>
											<Icon name="refresh" size={13} />
											Re-sync
										</Button>
										{pendingRemove === `${a.platform}:${a.username}` ? (
											<>
												<Button
													size="sm"
													variant="danger"
													disabled={busy}
													onClick={() => void disconnect(a)}
												>
													Remove
													{a.gameCount
														? ` + ${a.gameCount} game${a.gameCount === 1 ? "" : "s"}`
														: ""}
												</Button>
												<Button
													size="sm"
													variant="secondary"
													disabled={busy}
													onClick={() => setPendingRemove(null)}
												>
													Cancel
												</Button>
											</>
										) : (
											<Button
												size="sm"
												variant="danger"
												disabled={busy}
												onClick={() => setPendingRemove(`${a.platform}:${a.username}`)}
												aria-label={`Disconnect ${a.username}`}
											>
												<Icon name="trash" size={13} />
												Disconnect
											</Button>
										)}
									</div>
								</li>
							))}
						</ul>
					</PanelBody>
				</Panel>
			)}
		</div>
	);
}

export default PlatformConnect;
