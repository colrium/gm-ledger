"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { api, type GameSummary } from "@/app/lib/api";
import { useAccountStore } from "@/app/store/accountStore";
import { Card, CardBody, CardHeader, Spinner } from "@/app/components/ui";

type ResultFilter = "all" | "win" | "loss" | "draw";
type SpeedFilter = "all" | "BULLET" | "BLITZ" | "RAPID" | "CLASSICAL";

interface GameWithMeta extends GameSummary {
	playerResult: "WIN" | "LOSS" | "DRAW" | "UNKNOWN";
}

/**
 * Game library: lists imported games for linked accounts with filters.
 * Reads games from the backend; falls back to a friendly empty state offline.
 */
export function GameLibrary() {
	const { accounts } = useAccountStore();
	const [games, setGames] = useState<GameWithMeta[] | null>(null);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [loadedFor, setLoadedFor] = useState<string>("");

	const [resultFilter, setResultFilter] = useState<ResultFilter>("all");
	const [speedFilter, setSpeedFilter] = useState<SpeedFilter>("all");
	const [query, setQuery] = useState("");

	const load = async () => {
		if (accounts.length === 0) return;
		setLoading(true);
		setError(null);
		try {
			const account = accounts[0];
			const key = `${account.platform}:${account.username}`;
			const list = await api.listGames(account.accountId ?? account.username);
			const withMeta: GameWithMeta[] = (list as GameWithMeta[]).map((g) => ({
				...g,
				playerResult: "UNKNOWN",
			}));
			setGames(withMeta);
			setLoadedFor(key);
		} catch (err) {
			setError((err as Error).message);
			setGames([]);
		} finally {
			setLoading(false);
		}
	};

	const filtered = useMemo(() => {
		if (!games) return [];
		return games.filter((g) => {
			if (resultFilter !== "all" && g.playerResult !== resultFilter.toUpperCase())
				return false;
			if (
				speedFilter !== "all" &&
				(g.timeClass ?? "").toUpperCase() !== speedFilter
			)
				return false;
			if (query) {
				const q = query.toLowerCase();
				const haystack = `${g.whiteUsername ?? ""} ${g.blackUsername ?? ""} ${
					g.openingName ?? ""
				}`.toLowerCase();
				if (!haystack.includes(q)) return false;
			}
			return true;
		});
	}, [games, resultFilter, speedFilter, query]);

	return (
		<div className="space-y-4">
			<Card>
				<CardHeader>Filters</CardHeader>
				<CardBody className="space-y-3">
					<div className="flex flex-wrap gap-2">
						{(["all", "win", "loss", "draw"] as ResultFilter[]).map((r) => (
							<button
								key={r}
								type="button"
								onClick={() => setResultFilter(r)}
								className={`rounded px-3 py-1 text-xs font-bold uppercase ${
									resultFilter === r
										? "bg-[#81b64c] text-white"
										: "bg-neutral-100 text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300"
								}`}
							>
								{r}
							</button>
						))}
					</div>
					<div className="flex flex-wrap gap-2">
						{(["all", "BULLET", "BLITZ", "RAPID", "CLASSICAL"] as SpeedFilter[]).map(
							(s) => (
								<button
									key={s}
									type="button"
									onClick={() => setSpeedFilter(s)}
									className={`rounded px-3 py-1 text-xs font-bold ${
										speedFilter === s
											? "bg-neutral-800 text-white dark:bg-neutral-200 dark:text-neutral-900"
											: "bg-neutral-100 text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300"
									}`}
								>
									{s.toLowerCase()}
								</button>
							),
						)}
					</div>
					<input
						value={query}
						onChange={(e) => setQuery(e.target.value)}
						placeholder="Search opponent or opening…"
						className="w-full rounded border border-neutral-300 bg-white px-3 py-2 text-sm dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-100"
					/>
				</CardBody>
			</Card>

			<Card>
				<CardHeader>
					Games {loadedFor && <span className="ml-1 font-normal">({loadedFor})</span>}
				</CardHeader>
				<CardBody>
					{accounts.length === 0 ? (
						<p className="text-sm text-neutral-500 dark:text-neutral-400">
							No linked accounts yet —{" "}
							<Link href="/settings" className="font-semibold text-[#5d8c33] hover:underline dark:text-[#a3d977]">
								connect one in Settings
							</Link>
							.
						</p>
					) : games === null ? (
						<div className="flex flex-col items-center gap-3 py-6">
							<p className="text-sm text-neutral-500">
								{loading ? <Spinner label="Loading games" /> : "Load your imported games"}
							</p>
							{!loading && (
								<button
									type="button"
									onClick={load}
									className="text-sm font-semibold text-[#5d8c33] hover:underline dark:text-[#a3d977]"
								>
									Load games
								</button>
							)}
						</div>
					) : error ? (
						<p className="text-sm text-red-600">
							{error} — is the backend running?
						</p>
					) : filtered.length === 0 ? (
						<p className="text-sm text-neutral-500 dark:text-neutral-400">
							No games match the current filters.
						</p>
					) : (
						<ul className="divide-y divide-neutral-200 dark:divide-neutral-700">
							{filtered.slice(0, 100).map((g) => (
								<li key={g.id} className="flex items-center justify-between py-2 text-sm">
									<div className="min-w-0">
										<p className="truncate font-semibold text-neutral-800 dark:text-neutral-100">
											{g.whiteUsername} vs {g.blackUsername}
										</p>
										<p className="text-xs text-neutral-400">
											{g.platform === "CHESS_COM" ? "chess.com" : "Lichess"}
											{g.timeClass ? ` · ${g.timeClass.toLowerCase()}` : ""}
											{g.openingName ? ` · ${g.openingName}` : ""}
											{g.playedAt
												? ` · ${new Date(g.playedAt).toLocaleDateString()}`
												: ""}
										</p>
									</div>
									<Link
										href={`/analyze?gameId=${g.id}`}
										className="shrink-0 text-xs font-bold text-[#5d8c33] hover:underline dark:text-[#a3d977]"
									>
										Analyze →
									</Link>
								</li>
							))}
						</ul>
					)}
				</CardBody>
			</Card>
		</div>
	);
}

export default GameLibrary;
