"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/app/components/icons";
import { api, type GameSummary } from "@/app/lib/api";
import { startBatchAnalysis } from "@/app/lib/analysisApi";
import {
	endReasonLabel,
	resultLabel,
	resultToneClass,
} from "@/app/lib/gameResult";
import { SAMPLE_LIBRARY } from "@/app/lib/sampleData";
import { toLinkedAccounts } from "@/app/lib/linkedAccounts";
import { useAccountStore, useLinkedAccounts } from "@/app/store/accountStore";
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
 * scope exactly what the table shows. Every state is written out: unlinked,
 * unloaded, loading, failed, or filtered to nothing.
 */
export function GameLibrary() {
	const accounts = useLinkedAccounts();
	const { userId, setAccounts } = useAccountStore();
	const [hydrating, setHydrating] = useState(false);
	const [games, setGames] = useState<GameSummary[] | null>(null);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [loadedFor, setLoadedFor] = useState<string>("");
	const [batch, setBatch] = useState<{ queued: number } | null>(null);
	const [batchError, setBatchError] = useState<string | null>(null);
	const [queueing, setQueueing] = useState(false);

	const [speedFilter, setSpeedFilter] = useState<SpeedFilter>("all");
	const [query, setQuery] = useState("");
	const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({
		key: "playedAt",
		dir: "desc",
	});
	/** Rendered rows: the whole imported archive is loaded, shown 100 at a time. */
	const [visible, setVisible] = useState(100);

	useEffect(() => {
		setVisible(100);
	}, [loadedFor, speedFilter, query, sort.key, sort.dir]);

	const accountLabel = (a: (typeof accounts)[number]) =>
		`${a.platform === "CHESS_COM" ? "chess.com" : "Lichess"} · ${a.username}`;

	/**
	 * A fresh browser has an empty local cache even while the server knows the
	 * user's links (e.g. after signing in on another device), which used to show
	 * "No linked account yet" over a full archive. Ask the server first.
	 */
	useEffect(() => {
		if (!userId || accounts.length > 0) return;
		let cancelled = false;
		setHydrating(true);
		api
			.listAccounts(userId)
			.then((rows) => {
				if (!cancelled) setAccounts(toLinkedAccounts(rows));
			})
			.catch(() => {
				/* offline: the unlinked state stays, as before */
			})
			.finally(() => {
				if (!cancelled) setHydrating(false);
			});
		return () => {
			cancelled = true;
		};
	}, [userId, accounts.length, setAccounts]);

	/**
	 * Read every linked account, not just the first: connecting a second
	 * platform must not hide the games imported through it.
	 */
	const load = async () => {
		if (accounts.length === 0) return;
		setLoading(true);
		setError(null);
		try {
			const pages = await Promise.all(
				accounts.map((a) => api.listGames(a.accountId ?? a.username)),
			);
			const seen = new Set<string>();
			const list = pages.flat().filter((g) => {
				if (seen.has(g.id)) return false;
				seen.add(g.id);
				return true;
			});
			setGames(list);
			setLoadedFor(accounts.map(accountLabel).join(" + "));
		} catch (err) {
			setError(
				`${(err as Error).message}. Is the backend running, or has this account synced yet?`,
			);
			setGames([]);
		} finally {
			setLoading(false);
		}
	};

	/** Games the batch button can start: no completed run and nothing in flight. */
	const unanalysed = useMemo(
		() =>
			(games ?? [])
				.filter(
					(g) =>
						g.analysisStatus !== "COMPLETED" &&
						g.analysisStatus !== "PENDING" &&
						g.analysisStatus !== "RUNNING",
				)
				.slice(0, 10),
		[games],
	);

	const hasInFlight = (games ?? []).some(
		(g) => g.analysisStatus === "PENDING" || g.analysisStatus === "RUNNING",
	);

	/**
	 * Show the archive as soon as the links are known, including the list just
	 * hydrated from the server, instead of waiting for a "Load games" click.
	 */
	useEffect(() => {
		if (accounts.length === 0 || loadedFor) return;
		void load();
		// `load` closes over the current accounts; the labels are the trigger.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [accounts.map(accountLabel).join(" + "), loadedFor]);

	/**
	 * While the queue is working through a batch, refresh so queued → running →
	 * analyzed is visible without pressing Refresh after every game.
	 */
	useEffect(() => {
		if (!hasInFlight) return;
		const timer = setInterval(() => {
			void load();
		}, 5_000);
		return () => clearInterval(timer);
		// `load` closes over the current account; the boolean is the real trigger.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [hasInFlight]);

	const analyseRecent = async () => {
		if (unanalysed.length === 0) return;
		setQueueing(true);
		setBatchError(null);
		setBatch(null);
		try {
			const result = await startBatchAnalysis(
				unanalysed.map((g) => g.id),
			);
			setBatch(result);
			void load();
		} catch (err) {
			setBatchError((err as Error).message);
		} finally {
			setQueueing(false);
		}
	};

	/** The library's one status vocabulary, shared with the analysis panel. */
	const analysisCell = (game: GameSummary) => {
		switch (game.analysisStatus) {
			case "COMPLETED":
				return <Badge tone="best">Analyzed</Badge>;
			case "RUNNING":
				return <Badge tone="accent">Running</Badge>;
			case "PENDING":
				return <Badge>Queued</Badge>;
			case "FAILED":
				return <Badge tone="blunder">Failed</Badge>;
			case "CANCELLED":
				return <Badge tone="inaccuracy">Cancelled</Badge>;
			default:
				return <span className="text-xs text-dim">Not yet</span>;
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
			{accounts.length === 0 && !hydrating ? (
				<>
					<EmptyState
						title="No linked account yet"
						body="GML reads your games from chess.com or Lichess. Connect a public username to import them: no password, ever."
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
																															Result
																														</th>
																														<th
																															scope="col"
																															className="px-3 py-2 text-left text-[11px] font-medium uppercase tracking-[0.08em]"
																														>
																															Detail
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
												</td>
												<td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-muted">
													{g.result}
												</td>
												<td className="max-w-40 px-3 py-2 text-xs text-muted">
													<span className="block truncate">
												{endReasonLabel(g.endReason) ?? "Not available"}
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
								<div className="flex items-center gap-2">
									<Button
										size="sm"
										onClick={analyseRecent}
										disabled={
											queueing || unanalysed.length === 0
										}
										title={
											unanalysed.length === 0
												? "Every loaded game is analysed or already queued"
												: `Queue the ${unanalysed.length} most recent unanalysed game(s)`
										}
									>
										{queueing
											? "Queueing…"
											: `Analyse recent ${unanalysed.length || ""}`.trim()}
									</Button>
									<Button
										size="sm"
										onClick={load}
										disabled={loading || accounts.length === 0}
									>
										<Icon name="refresh" size={13} />
										{loading
											? "Loading…"
											: games
												? "Refresh"
												: "Load games"}
									</Button>
								</div>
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

							{batch && (
								<div className="px-4 pt-4">
									<Message kind="info">
										Queued {batch.queued} game(s) for analysis. The queue runs
										one at a time; this list refreshes as each finishes.
									</Message>
								</div>
							)}
							{batchError && (
								<div className="px-4 pt-4">
									<Message kind="err">{batchError}</Message>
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
										body={`Load the archive for ${accounts
											.map((a) => a.username)
											.join(" and ")}. Loading reads the games you already imported: it does not re-sync from the platform.`}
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
												<th
													scope="col"
													className="px-3 py-2 text-left text-[11px] font-medium uppercase tracking-[0.08em]"
												>
													Result
												</th>
												<th
													scope="col"
													className="px-3 py-2 text-left text-[11px] font-medium uppercase tracking-[0.08em]"
												>
													Detail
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
											{filtered.slice(0, visible).map((g) => (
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
															: "Not available"}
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
													<td
														className={`whitespace-nowrap px-3 py-2 text-xs font-medium ${resultToneClass(
															g.result,
														)}`}
													>
												{resultLabel(g.result) ?? "Not available"}
													</td>
													<td className="max-w-40 px-3 py-2 text-xs text-muted">
														<span className="block truncate">
															{endReasonLabel(g.endReason) ?? "Not available"}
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
															"Not available"}
													</td>
													<td className="whitespace-nowrap px-3 py-2">
														{analysisCell(g)}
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
							{games !== null && filtered.length > visible && (
								<div className="flex flex-wrap items-center justify-between gap-3 border-t border-seam px-3 py-2">
									<p className="text-xs text-dim">
										Showing {visible} of {filtered.length} games.
									</p>
									<Button
										size="sm"
										variant="secondary"
										onClick={() => setVisible((v) => v + 200)}
									>
										Show more
									</Button>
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
