"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Icon } from "@/app/components/icons";
import { api, type GameSummary } from "@/app/lib/api";
import { SAMPLE_LIBRARY } from "@/app/lib/sampleData";
import { useLinkedAccounts } from "@/app/store/accountStore";
import {
	Badge,
	Button,
	EmptyState,
	Input,
	Message,
	Panel,
	PanelBody,
	PanelHeader,
	SampleNotice,
	Skeleton,
} from "@/app/components/ui";

type SpeedFilter = "all" | "BULLET" | "BLITZ" | "RAPID" | "CLASSICAL";
type SortKey = "playedAt" | "openingName" | "timeClass";

const SPEEDS: { id: SpeedFilter; label: string }[] = [
	{ id: "all", label: "All" },
	{ id: "BULLET", label: "Bullet" },
	{ id: "BLITZ", label: "Blitz" },
	{ id: "RAPID", label: "Rapid" },
	{ id: "CLASSICAL", label: "Classical" },
];

/** One segmented control, used for both filter rows. */
function Segmented<T extends string>({
	options,
	value,
	onChange,
	label,
}: {
	options: { id: T; label: string }[];
	value: T;
	onChange: (v: T) => void;
	label: string;
}) {
	return (
		<div
			role="group"
			aria-label={label}
			className="flex overflow-hidden rounded-[3px] border border-seam"
		>
			{options.map((option, i) => {
				const active = option.id === value;
				return (
					<button
						key={option.id}
						type="button"
						aria-pressed={active}
						onClick={() => onChange(option.id)}
						className={`h-7 px-2.5 text-xs font-medium transition-colors ${
							i > 0 ? "border-l border-seam" : ""
						} ${
							active
								? "bg-accent text-accent-ink"
								: "bg-raised text-muted hover:text-ink"
						}`}
					>
						{option.label}
					</button>
				);
			})}
		</div>
	);
}

/**
 * Game library: the imported archive as a sortable table, with filters that
 * scope exactly what the table shows. Every state — unlinked, unloaded,
 * loading, failed, filtered to nothing — is written out.
 */
export function GameLibrary() {
	const accounts = useLinkedAccounts();
	const [games, setGames] = useState<GameSummary[] | null>(null);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [loadedFor, setLoadedFor] = useState<string>("");

	const [speedFilter, setSpeedFilter] = useState<SpeedFilter>("all");
	const [query, setQuery] = useState("");
	const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({
		key: "playedAt",
		dir: "desc",
	});

	const account = accounts[0];

	const load = async () => {
		if (!account) return;
		setLoading(true);
		setError(null);
		try {
			const list = await api.listGames(
				account.accountId ?? account.username,
			);
			setGames(list);
			setLoadedFor(
				`${account.platform === "CHESS_COM" ? "chess.com" : "Lichess"} · ${account.username}`,
			);
		} catch (err) {
			setError(
				`${(err as Error).message}. Is the backend running, or has this account synced yet?`,
			);
			setGames([]);
		} finally {
			setLoading(false);
		}
	};

	const filtered = useMemo(() => {
		const rows = (games ?? []).filter((g) => {
			if (
				speedFilter !== "all" &&
				(g.timeClass ?? "").toUpperCase() !== speedFilter
			)
				return false;
			if (query) {
				const q = query.toLowerCase();
				const haystack =
					`${g.whiteUsername ?? ""} ${g.blackUsername ?? ""} ${
						g.openingName ?? ""
					}`.toLowerCase();
				if (!haystack.includes(q)) return false;
			}
			return true;
		});

		const dir = sort.dir === "asc" ? 1 : -1;
		return rows.sort((a, b) => {
			const av = String(a[sort.key] ?? "");
			const bv = String(b[sort.key] ?? "");
			return av.localeCompare(bv) * dir;
		});
	}, [games, speedFilter, query, sort]);

	const sortHeader = (
		key: SortKey,
		label: string,
		align: "left" | "right" = "left",
	) => {
		const active = sort.key === key;
		return (
			<th
				scope="col"
				aria-sort={
					active
						? sort.dir === "asc"
							? "ascending"
							: "descending"
						: "none"
				}
				className={`px-3 py-2 font-medium ${align === "right" ? "text-right" : "text-left"}`}
			>
				<button
					type="button"
					onClick={() =>
						setSort((s) =>
							s.key === key
								? { key, dir: s.dir === "asc" ? "desc" : "asc" }
								: {
										key,
										dir:
											key === "playedAt" ? "desc" : "asc",
									},
						)
					}
					className={`inline-flex items-center gap-1 text-[11px] uppercase tracking-[0.08em] transition-colors hover:text-ink ${
						active ? "text-ink" : "text-dim"
					}`}
				>
					{label}
					<Icon
						name="sort"
						size={12}
						className={`${
							active
								? `text-accent ${sort.dir === "asc" ? "rotate-180" : ""}`
								: "opacity-40"
						}`}
					/>
				</button>
			</th>
		);
	};

	return (
		<div className="flex flex-col gap-4">
			{accounts.length === 0 ? (
				<>
					<EmptyState
						title="No linked account yet"
						body="GML reads your games from chess.com or Lichess. Connect a public username to import them — no password, ever."
						action={
							<Link href="/settings">
								<Button size="sm" variant="primary">
									Connect a platform
								</Button>
							</Link>
						}
					/>

					{/* The table is the point of this screen, so it ships with
					    sample rows rather than waiting for an account. */}
					<Panel>
						<PanelHeader
							action={
								<Link href="/analyze">
									<span className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
										Open study game
										<Icon name="next" size={12} />
									</span>
								</Link>
							}
						>
							Archive
						</PanelHeader>
						<PanelBody className="px-0 py-0">
							<div className="px-4 pt-4">
								<SampleNotice>
									Synthetic games shown for layout only. No
									account is connected and nothing here is a
									real player&apos;s record.
								</SampleNotice>
							</div>
							<div className="overflow-x-auto">
								<table className="w-full border-collapse text-sm">
									<thead className="border-y border-seam">
										<tr className="text-dim">
											<th
												scope="col"
												className="px-3 py-2 text-left text-[11px] font-medium uppercase tracking-[0.08em]"
											>
												Played
											</th>
											<th
												scope="col"
												className="px-3 py-2 text-left text-[11px] font-medium uppercase tracking-[0.08em]"
											>
												Game
											</th>
											<th
												scope="col"
												className="px-3 py-2 text-left text-[11px] font-medium uppercase tracking-[0.08em]"
											>
												Opening
											</th>
											<th
												scope="col"
												className="px-3 py-2 text-left text-[11px] font-medium uppercase tracking-[0.08em]"
											>
												Class
											</th>
											<th
												scope="col"
												className="px-3 py-2 text-left text-[11px] font-medium uppercase tracking-[0.08em]"
											>
												Analysis
											</th>
											<th
												scope="col"
												className="px-3 py-2 text-right text-[11px] font-medium uppercase tracking-[0.08em]"
											>
												<span className="sr-only">
													Open
												</span>
											</th>
										</tr>
									</thead>
									<tbody className="divide-y divide-seam">
										{SAMPLE_LIBRARY.map((g) => (
											<tr
												key={g.id}
												className="transition-colors hover:bg-raised/60"
											>
												<td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-dim">
													{new Date(
														g.playedAt,
													).toLocaleDateString(
														undefined,
														{
															month: "short",
															day: "numeric",
															year: "2-digit",
														},
													)}
												</td>
												<td className="max-w-64 px-3 py-2">
													<span className="block truncate text-ink">
														{g.white} vs {g.black}
													</span>
													<span className="font-mono text-xs text-dim">
														{g.result}
													</span>
												</td>
												<td className="max-w-56 px-3 py-2">
													<span className="block truncate text-muted">
														{g.opening}
													</span>
												</td>
												<td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-muted">
													{g.timeClass.toLowerCase()}
												</td>
												<td className="whitespace-nowrap px-3 py-2">
													{g.hasAnalysis ? (
														<Badge tone="best">
															Analyzed
														</Badge>
													) : (
														<span className="text-xs text-dim">
															Not yet
														</span>
													)}
												</td>
												<td className="px-3 py-2 text-right">
													<Link
														href="/analyze"
														className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
													>
														Open
														<Icon
															name="next"
															size={12}
														/>
													</Link>
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						</PanelBody>
					</Panel>
				</>
			) : (
				<>
					<Panel>
						<PanelBody className="flex flex-wrap items-center gap-x-4 gap-y-3">
							<Segmented
								label="Time class"
								options={SPEEDS}
								value={speedFilter}
								onChange={setSpeedFilter}
							/>
							<Input
								value={query}
								onChange={(e) => setQuery(e.target.value)}
								placeholder="Search player or opening"
								aria-label="Search games"
								className="h-7 w-full max-w-64 text-xs"
							/>
							{games !== null && (
								<p className="ml-auto font-mono text-xs text-dim">
									{filtered.length} of {games.length}
								</p>
							)}
						</PanelBody>
					</Panel>

					<Panel>
						<PanelHeader
							action={
								<Button
									size="sm"
									onClick={load}
									disabled={loading || !account}
								>
									<Icon name="refresh" size={13} />
									{loading
										? "Loading…"
										: games
											? "Refresh"
											: "Load games"}
								</Button>
							}
						>
							{loadedFor ? `Games · ${loadedFor}` : "Games"}
						</PanelHeader>

						<PanelBody className="px-0 py-0">
							{error && (
								<div className="px-4 pt-4">
									<Message kind="err">{error}</Message>
								</div>
							)}

							{loading && games === null ? (
								<div className="flex flex-col gap-2 p-4">
									{[0, 1, 2, 3, 4].map((i) => (
										<Skeleton key={i} className="h-9" />
									))}
								</div>
							) : games === null ? (
								<div className="p-4">
									<EmptyState
										title="Games have not been loaded"
										body={`Load the archive for ${
											account?.username ?? "your account"
										}. Loading reads the games you already imported — it does not re-sync from the platform.`}
									/>
								</div>
							) : filtered.length === 0 ? (
								<div className="p-4">
									<EmptyState
										title="No games match these filters"
										body="Widen the time class or clear the search to see the rest of the archive."
										action={
											<Button
												size="sm"
												onClick={() => {
													setSpeedFilter("all");
													setQuery("");
												}}
											>
												Clear filters
											</Button>
										}
									/>
								</div>
							) : (
								<div className="overflow-x-auto">
									<table className="w-full border-collapse text-sm">
										<thead className="border-b border-seam">
											<tr className="text-dim">
												{sortHeader(
													"playedAt",
													"Played",
												)}
												<th
													scope="col"
													className="px-3 py-2 text-left text-[11px] font-medium uppercase tracking-[0.08em]"
												>
													Game
												</th>
												{sortHeader(
													"openingName",
													"Opening",
												)}
												{sortHeader(
													"timeClass",
													"Class",
												)}
												<th
													scope="col"
													className="px-3 py-2 text-left text-[11px] font-medium uppercase tracking-[0.08em]"
												>
													Analysis
												</th>
												<th
													scope="col"
													className="px-3 py-2 text-right text-[11px] font-medium uppercase tracking-[0.08em]"
												>
													<span className="sr-only">
														Open
													</span>
												</th>
											</tr>
										</thead>
										<tbody className="divide-y divide-seam">
											{filtered.slice(0, 100).map((g) => (
												<tr
													key={g.id}
													className="transition-colors hover:bg-raised/60"
												>
													<td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-dim">
														{g.playedAt
															? new Date(
																	g.playedAt,
																).toLocaleDateString(
																	undefined,
																	{
																		month: "short",
																		day: "numeric",
																		year: "2-digit",
																	},
																)
															: "—"}
													</td>
													<td className="max-w-64 px-3 py-2">
														<span className="block truncate text-ink">
															{g.whiteUsername ??
																"?"}{" "}
															vs{" "}
															{g.blackUsername ??
																"?"}
														</span>
														<span className="text-xs text-dim">
															{g.platform ===
															"CHESS_COM"
																? "chess.com"
																: "Lichess"}
														</span>
													</td>
													<td className="max-w-56 px-3 py-2">
														<span className="block truncate text-muted">
															{g.openingName ??
																"Unclassified"}
														</span>
													</td>
													<td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-muted">
														{g.timeClass?.toLowerCase() ??
															"—"}
													</td>
													<td className="whitespace-nowrap px-3 py-2">
														{g.hasAnalysis ? (
															<Badge tone="best">
																Analyzed
															</Badge>
														) : (
															<span className="text-xs text-dim">
																Not yet
															</span>
														)}
													</td>
													<td className="px-3 py-2 text-right">
														<Link
															href={`/analyze?gameId=${g.id}`}
															className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
														>
															Open
															<Icon
																name="next"
																size={12}
															/>
														</Link>
													</td>
												</tr>
											))}
										</tbody>
									</table>
								</div>
							)}
						</PanelBody>
					</Panel>
				</>
			)}
		</div>
	);
}

export default GameLibrary;
