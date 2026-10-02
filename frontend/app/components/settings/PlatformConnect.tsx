"use client";

import { useState } from "react";
import { api, type PlatformName } from "@/app/lib/api";
import { useAccountStore } from "@/app/store/accountStore";
import { Button, Card, CardBody, CardHeader } from "@/app/components/ui";

const PLATFORMS: { id: PlatformName; label: string; hint: string }[] = [
	{ id: "CHESS_COM", label: "chess.com", hint: "Public archives — username only" },
	{ id: "LICHESS", label: "Lichess", hint: "Public games — username only" },
];

export function PlatformConnect() {
	const { accounts, link, markSynced, remove, userId } = useAccountStore();
	const [username, setUsername] = useState("");
	const [platform, setPlatform] = useState<PlatformName>("CHESS_COM");
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(
		null,
	);

	const connectAndSync = async () => {
		const trimmed = username.trim();
		if (trimmed.length < 2) {
			setMessage({ kind: "err", text: "Enter a username first." });
			return;
		}
		setBusy(true);
		setMessage(null);
		try {
			await api.linkAccount(userId, platform, trimmed);
			link({ platform, username: trimmed });
			const result = await api.syncGames(userId, platform, trimmed);
			markSynced(platform, trimmed);
			setMessage({
				kind: "ok",
				text: `Imported ${result.imported} games (${result.skipped} skipped).`,
			});
			setUsername("");
		} catch (err) {
			setMessage({ kind: "err", text: (err as Error).message });
		} finally {
			setBusy(false);
		}
	};

	const resync = async (p: PlatformName, u: string) => {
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
		<div className="space-y-4">
			<Card>
				<CardHeader>Connect a platform</CardHeader>
				<CardBody className="space-y-3">
					<div className="flex gap-2">
						{PLATFORMS.map((p) => (
							<button
								key={p.id}
								type="button"
								onClick={() => setPlatform(p.id)}
								className={`rounded border px-3 py-1.5 text-sm font-semibold ${
									platform === p.id
										? "border-[#81b64c] bg-[#81b64c]/10 text-[#5d8c33] dark:text-[#a3d977]"
										: "border-neutral-300 text-neutral-600 dark:border-neutral-600 dark:text-neutral-300"
								}`}
							>
								{p.label}
							</button>
						))}
					</div>
					<p className="text-xs text-neutral-400">
						{PLATFORMS.find((p) => p.id === platform)?.hint}
					</p>
					<div className="flex gap-2">
						<input
							value={username}
							onChange={(e) => setUsername(e.target.value)}
							placeholder="Platform username"
							className="flex-1 rounded border border-neutral-300 bg-white px-3 py-2 text-sm dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-100"
						/>
						<Button onClick={connectAndSync} disabled={busy}>
							{busy ? "Syncing…" : "Connect & import"}
						</Button>
					</div>
				</CardBody>
			</Card>

			{accounts.length > 0 && (
				<Card>
					<CardHeader>Linked accounts</CardHeader>
					<CardBody className="space-y-2">
						{accounts.map((a) => (
							<div
								key={`${a.platform}:${a.username}`}
								className="flex items-center justify-between rounded border border-neutral-200 px-3 py-2 text-sm dark:border-neutral-700"
							>
								<div>
									<span className="font-semibold text-neutral-800 dark:text-neutral-100">
										{a.username}
									</span>
									<span className="ml-2 text-xs text-neutral-400">
										{a.platform === "CHESS_COM" ? "chess.com" : "Lichess"}
										{a.lastSyncedAt
											? ` · synced ${new Date(a.lastSyncedAt).toLocaleDateString()}`
											: ""}
									</span>
								</div>
								<div className="flex gap-2">
									<Button
										size="sm"
										variant="secondary"
										disabled={busy}
										onClick={() => resync(a.platform, a.username)}
									>
										Re-sync
									</Button>
									<Button
										size="sm"
										variant="ghost"
										onClick={() => remove(a.platform, a.username)}
									>
										Remove
									</Button>
								</div>
							</div>
						))}
					</CardBody>
				</Card>
			)}

			{message && (
				<p
					className={`text-sm font-semibold ${
						message.kind === "ok" ? "text-[#5d8c33] dark:text-[#a3d977]" : "text-red-600"
					}`}
				>
					{message.text}
				</p>
			)}
		</div>
	);
}

export default PlatformConnect;
