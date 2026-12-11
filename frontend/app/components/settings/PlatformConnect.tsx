"use client";

import { useCallback, useEffect, useState } from "react";
import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import { mdiLinkVariant, mdiRefresh, mdiTrashCanOutline } from "@mdi/js";
import {
	api,
	type BotArchiveSummary,
	type PlatformName,
} from "@/app/lib/api";
import { toLinkedAccounts } from "@/app/lib/linkedAccounts";
import {
	useAccountStore,
	useLinkedAccounts,
	type LinkedAccount,
} from "@/app/store/accountStore";
import {
	Badge,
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
 * danger treatment: it never sits beside a primary action.
 */
export function PlatformConnect() {
	const accounts = useLinkedAccounts();
	const { markSynced, remove, setAccounts, userId } = useAccountStore();
	const [username, setUsername] = useState("");
	const [platform, setPlatform] = useState<PlatformName>("CHESS_COM");
	const [busy, setBusy] = useState(false);
	const [pendingRemove, setPendingRemove] = useState<string | null>(null);
	const [tokenDrafts, setTokenDrafts] = useState<Record<string, string>>({});
	const [tokenBusy, setTokenBusy] = useState<string | null>(null);
	const [message, setMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(
		null,
	);
	const [botArchives, setBotArchives] = useState<BotArchiveSummary[]>([]);

	// The server is the source of truth for what is linked: a fresh browser has
	// an empty localStorage cache even when accounts already exist.
	const refresh = useCallback(async () => {
		if (!userId) return;
		try {
			const rows = await api.listAccounts(userId);
			setAccounts(toLinkedAccounts(rows));
		} catch {
			/* offline: keep showing the cache so Settings still renders */
		}
		try {
			setBotArchives(await api.listBotArchives());
		} catch {
			/* offline: the bot list is additive and never blocks Settings */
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
			// Sync first: the backend only creates the account row once the
			// platform has accepted the username, so a bad username no longer
			// leaves an empty link behind. syncGames upserts the account row
			// itself, so the refresh below is what supplies its id (and the
			// server-owned game count / sync time).
			const result = await api.syncGames(userId, platform, trimmed);
			// The server owns the game count and sync time; refresh so the
			// list and its Remove confirm agree with what is actually stored.
			await refresh();
			setMessage({
				kind: "ok",
				text: `Imported ${result.imported} games (${result.skipped} already stored).`,
			});
			setUsername("");
		} catch (err) {
			// Restore the server's list so a failed connect leaves no row behind.
			await refresh();
			setMessage({ kind: "err", text: (err as Error).message });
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
						? `${account.username} disconnected: ${gamesDeleted} imported games removed.`
						: `${account.username} disconnected.`,
			});
		} catch (err) {
			setMessage({ kind: "err", text: (err as Error).message });
		} finally {
			setBusy(false);
		}
	};

	const tokenKey = (a: LinkedAccount) => `${a.platform}:${a.username}`;

	/**
	 * Lichess tokens make private games importable. The server validates the
	 * token against Lichess before storing it and never echoes it back, so the
	 * field is always empty and the row only reports whether one is saved.
	 */
	const saveToken = async (a: LinkedAccount) => {
		if (!userId) return;
		const key = tokenKey(a);
		const token = (tokenDrafts[key] ?? "").trim();
		if (token.length < 8) {
			setMessage({
				kind: "err",
				text: "Paste a Lichess personal token with the read:games scope.",
			});
			return;
		}
		setTokenBusy(key);
		setMessage(null);
		try {
			await api.setPlatformToken(userId, a.platform, a.username, token);
			setTokenDrafts((drafts) => ({ ...drafts, [key]: "" }));
			await refresh();
			setMessage({
				kind: "ok",
				text: `${a.username}: Lichess token saved: private games can be imported.`,
			});
		} catch (err) {
			setMessage({ kind: "err", text: (err as Error).message });
		} finally {
			setTokenBusy(null);
		}
	};

	const removeToken = async (a: LinkedAccount) => {
		if (!userId) return;
		const key = tokenKey(a);
		setTokenBusy(key);
		setMessage(null);
		try {
			await api.clearPlatformToken(userId, a.platform, a.username);
			await refresh();
			setMessage({
				kind: "ok",
				text: `${a.username}: token removed. Public games still import.`,
			});
		} catch (err) {
			setMessage({ kind: "err", text: (err as Error).message });
		} finally {
			setTokenBusy(null);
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
							className="flex overflow-hidden rounded-[var(--radius-tight)] border border-seam"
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
								<Icon path={mdiLinkVariant} size="0.875rem" className="shrink-0" />
								{busy ? "Syncing…" : "Connect and import"}
							</Button>
						</div>
						{!userId && (
							<p className="text-xs text-dim">
								Sign in from the top bar to link an account. Imports are stored
								against your user.
							</p>
						)}
						<p className="text-xs text-dim">
							A first chess.com import reads every monthly archive, so it can
							take a few minutes. The request waits for it; later imports are
							incremental.
						</p>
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
											<Icon path={mdiRefresh} size="0.8125rem" className="shrink-0" />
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
												<Icon path={mdiTrashCanOutline} size="0.8125rem" className="shrink-0" />
												Disconnect
											</Button>
										)}
									</div>

									{a.platform === "LICHESS" && (
										<div className="mt-2 w-full border-t border-seam pt-2">
											<p className="text-xs text-dim">
												{a.hasToken
													? "Private-game token saved. Public games import without it."
													: "Public games import without a token. Add a Lichess token (read:games) to import private games."}
											</p>
											<div className="mt-2 flex flex-wrap items-end gap-2">
												<Field
													label="Lichess token"
													htmlFor={`lichess-token-${a.username}`}
													className="min-w-48 flex-1"
												>
													<Input
														id={`lichess-token-${a.username}`}
														type="password"
														autoComplete="off"
														placeholder="lip_…"
														value={tokenDrafts[tokenKey(a)] ?? ""}
														onChange={(e) =>
														setTokenDrafts((drafts) => ({
															...drafts,
															[tokenKey(a)]: e.target.value,
														}))}
													/>
												</Field>
												<Button
													size="sm"
													disabled={busy || tokenBusy === tokenKey(a)}
													onClick={() => void saveToken(a)}
												>
													Save token
												</Button>
												{a.hasToken && (
													<Button
														size="sm"
														variant="secondary"
														disabled={busy || tokenBusy === tokenKey(a)}
														onClick={() => void removeToken(a)}
													>
														Remove token
													</Button>
												)}
											</div>
										</div>
									)}
								</li>
							))}
						</ul>
					</PanelBody>
				</Panel>
			)}

			{botArchives.length > 0 && (
				<Panel>
					<PanelHeader>Bot archives</PanelHeader>
					<PanelBody className="px-0 py-0">
						<p className="px-4 pt-3 text-xs text-dim">
							Games imported to build a &quot;play like a player&quot; bot are
							kept here, apart from your linked accounts. They never appear in
							the library, progress, repertoire or dashboard.
						</p>
						<ul className="mt-2 divide-y divide-seam">
							{botArchives.map((a) => (
								<li
									key={a.id}
									className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
								>
									<div className="min-w-0">
										<p className="truncate text-sm font-medium text-ink">
											{a.username}
										</p>
										<p className="text-xs text-dim">
											{a.platform === "CHESS_COM" ? "chess.com" : "Lichess"}
											{` · ${a.gameCount} game${a.gameCount === 1 ? "" : "s"}`}
										</p>
									</div>
									<Badge tone="neutral">
										{a.shared ? "Shared bot" : "Used for bots"}
									</Badge>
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
