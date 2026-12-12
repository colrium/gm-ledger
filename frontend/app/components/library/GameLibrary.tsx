"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PaginationState, SortingState } from "@tanstack/react-table";
import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import { mdiChevronRight, mdiRefresh } from "@mdi/js";
import {
	api,
	type GameResult,
	type GameSummary,
	type PlatformName,
} from "@/app/lib/api";
import { resyncAccounts, describeResync } from "@/app/lib/accountSync";
import { startBatchAnalysis } from "@/app/lib/analysisApi";
import { autoResyncEnabled } from "@/app/lib/autoResync";
import { libraryEntryCount } from "@/app/lib/routeTracking";
import { SAMPLE_LIBRARY } from "@/app/lib/sampleData";
import { toLinkedAccounts } from "@/app/lib/linkedAccounts";
import { useAccountStore, useLinkedAccounts } from "@/app/store/accountStore";
import { useAnalysisWatch } from "@/app/hooks/useAnalysisWatch";
import {
	Button,
	DataTable,
	EmptyState,
	Message,
	Panel,
	PanelBody,
	PanelHeader,
	SampleNotice,
	Skeleton,
} from "@/app/components/ui";
import { AccuracyStrip } from "./AccuracyStrip";
import { gameColumns } from "./gameColumns";

type SpeedFilter = "all" | "BULLET" | "BLITZ" | "RAPID" | "CLASSICAL";
type PlatformFilter = "all" | PlatformName;
type ResultFilter = "all" | GameResult;

const PAGE_SIZE = 20;

const SPEEDS: { id: SpeedFilter; label: string }[] = [
	{ id: "all", label: "All" },
	{ id: "BULLET", label: "Bullet" },
	{ id: "BLITZ", label: "Blitz" },
	{ id: "RAPID", label: "Rapid" },
	{ id: "CLASSICAL", label: "Classical" },
];

const RESULTS: { id: ResultFilter; label: string }[] = [
	{ id: "all", label: "Any result" },
	{ id: "WIN", label: "Win" },
	{ id: "LOSS", label: "Loss" },
	{ id: "DRAW", label: "Draw" },
];

/** One segmented control, used for the time-class filter. */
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
			className="flex overflow-hidden rounded-[var(--radius-tight)] border border-seam"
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

function sampleResult(score: string): GameResult {
	if (score.startsWith("1")) return "WIN";
	if (score.startsWith("0")) return "LOSS";
	return "DRAW";
}

const SAMPLE_ROWS: GameSummary[] = SAMPLE_LIBRARY.map((game) => ({
	id: game.id,
	platform: "CHESS_COM",
	externalId: game.id,
	timeClass: game.timeClass,
	whiteUsername: game.white,
	blackUsername: game.black,
	result: sampleResult(game.result),
	endReason: game.endReason,
	openingName: game.opening,
	playedAt: game.playedAt,
	hasAnalysis: game.hasAnalysis,
	analysisStatus: game.hasAnalysis ? "COMPLETED" : null,
}));

/**
 * Game library: one page of the signed-in user's imported archive, fetched
 * from the server-scoped stream. Filters, sort and pagination all happen in
 * the backend; this component never walks the whole archive and never slices
 * a page it was given.
 *
 * Every state is written out: signed out / unlinked, hydrating, loading,
 * failed, filtered to nothing, or a page of games.
 */
export function GameLibrary() {
	const router = useRouter();
	const accounts = useLinkedAccounts();
	const { userId, setAccounts } = useAccountStore();
	const [hydrating, setHydrating] = useState(false);
	const [page, setPage] = useState<{
		data: GameSummary[];
		nextCursor: string | null;
	} | null>(null);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [refreshToken, setRefreshToken] = useState(0);
	const [resyncing, setResyncing] = useState(false);
	const [syncNote, setSyncNote] = useState<{
		kind: "info" | "err";
		text: string;
	} | null>(null);
	/** True when this mount arrived here from another route. */
	const entrySyncPending = useRef(libraryEntryCount() > 0);
	const [batch, setBatch] = useState<{ queued: number } | null>(null);
	const [batchError, setBatchError] = useState<string | null>(null);
	const [queueing, setQueueing] = useState(false);
	const loadInFlight = useRef(0);
	const reload = useCallback(() => setRefreshToken((n) => n + 1), []);

	/**
	 * Live analysis status (M71): runs queued or running on this page are
	 * watched over the socket, and a terminal event reloads the page so the
	 * badge, accuracies and graph update without Refresh. Reloads coalesce
	 * at 300ms: a batch of cache-hit runs finishing together is one request,
	 * not one per game.
	 */
	const pendingIds = useMemo(
		() =>
			(page?.data ?? [])
				.filter(
					(game) =>
						game.analysisStatus === "PENDING" ||
						game.analysisStatus === "RUNNING",
				)
				.map((game) => game.id),
		[page],
	);
	const terminalReloadTimer = useRef<ReturnType<typeof setTimeout> | null>(
		null,
	);
	const handleAnalysisTerminal = useCallback(() => {
		if (terminalReloadTimer.current) clearTimeout(terminalReloadTimer.current);
		terminalReloadTimer.current = setTimeout(() => {
			terminalReloadTimer.current = null;
			reload();
		}, 300);
	}, [reload]);
	const { watch, unwatch } = useAnalysisWatch(
		pendingIds,
		handleAnalysisTerminal,
	);
	useEffect(
		() => () => {
			if (terminalReloadTimer.current)
				clearTimeout(terminalReloadTimer.current);
		},
		[],
	);

	const [platform, setPlatform] = useState<PlatformFilter>("all");
	const [speedFilter, setSpeedFilter] = useState<SpeedFilter>("all");
	const [resultFilter, setResultFilter] = useState<ResultFilter>("all");
	const [query, setQuery] = useState("");
	const [openingQuery, setOpeningQuery] = useState("");
	const [sorting, setSorting] = useState<SortingState>([
		{ id: "playedAt", desc: true },
	]);
	const [pagination, setPagination] = useState<PaginationState>({
		pageIndex: 0,
		pageSize: PAGE_SIZE,
	});
	/** Cursor per page index; index 0 is always a fresh first page. */
	const [cursors, setCursors] = useState<(string | null)[]>([null]);

	const resetPage = useCallback(() => {
		setPagination((state) => ({ ...state, pageIndex: 0 }));
		setCursors([null]);
	}, []);
	const cursor = cursors[pagination.pageIndex] ?? null;
	const pageIndex = pagination.pageIndex;
	const pageSize = pagination.pageSize;
	const sortDesc = sorting[0]?.desc !== false;

	/** Debounce text before it becomes a first-page request. */
	useEffect(() => {
		const next = query.trim();
		if (next === openingQuery) return;
		const timer = setTimeout(() => {
			setOpeningQuery(next);
			resetPage();
		}, 300);
		return () => clearTimeout(timer);
	}, [query, openingQuery, resetPage]);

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
				/* offline: the unlinked state stays */
			})
			.finally(() => {
				if (!cancelled) setHydrating(false);
			});
		return () => {
			cancelled = true;
		};
	}, [userId, accounts.length, setAccounts]);

	/**
	 * One background resync per arrival from another route, never on a direct
	 * load. The library stays usable while it runs; a page reload follows only
	 * when the sync actually imported something.
	 *
	 * The run is deliberately not cancellable: StrictMode mounts, cleans up and
	 * mounts again, so a cleanup flag would abandon this run with the Refresh
	 * button stuck on "Syncing…" and nothing reloaded after the import.
	 */
	useEffect(() => {
		if (!entrySyncPending.current) return;
		// Cleared in a ref, not state: a state change here would rerun the
		// effect and its cleanup would cancel the sync it just started.
		entrySyncPending.current = false;
		if (!userId || !autoResyncEnabled()) return;
		setResyncing(true);
		resyncAccounts(userId)
			.then((summary) => {
				if (summary.accounts > 0) {
					setSyncNote({ kind: "info", text: describeResync(summary) });
					if (summary.imported > 0) reload();
				}
			})
			.catch((err) => {
				setSyncNote({
					kind: "err",
					text: `Could not resync accounts: ${(err as Error).message}`,
				});
			})
			.finally(() => setResyncing(false));
	}, [userId, reload]);

	/** Fetch exactly one page for the current cursor and filters. */
	useEffect(() => {
		if (!userId) {
			setPage(null);
			setLoading(false);
			return;
		}
		let cancelled = false;
		const requestId = ++loadInFlight.current;
		setLoading(true);
		setError(null);

		api
			.listGamesPage({
				cursor,
				take: pageSize,
				platform: platform === "all" ? undefined : platform,
				timeClass: speedFilter === "all" ? undefined : speedFilter,
				result: resultFilter === "all" ? undefined : resultFilter,
				opening: openingQuery || undefined,
				sort: "playedAt",
				dir: sortDesc ? "desc" : "asc",
			})
			.then((result) => {
				if (cancelled || requestId !== loadInFlight.current) return;
				setPage(result);
				setCursors((previous) => {
					const next = previous.slice(0, pageIndex + 1);
					if (result.nextCursor) next[pageIndex + 1] = result.nextCursor;
					return next;
				});
			})
			.catch((err) => {
				if (cancelled || requestId !== loadInFlight.current) return;
				setError(
					`${(err as Error).message}. Is the backend running, or has this account synced yet?`,
				);
				setPage({ data: [], nextCursor: null });
			})
			.finally(() => {
				if (!cancelled && requestId === loadInFlight.current) {
					setLoading(false);
				}
			});

		return () => {
			cancelled = true;
		};
	}, [
		userId,
		cursor,
		pageSize,
		platform,
		speedFilter,
		resultFilter,
		openingQuery,
		sortDesc,
		pageIndex,
		refreshToken,
	]);

	/**
	 * Refresh the library. With auto-resync on this finishes the account sync
	 * before fetching, so the page reflects what was just imported. Filters,
	 * sort and page are kept; a failed sync still loads the page.
	 */
	const refreshLibrary = async () => {
		if (autoResyncEnabled() && userId) {
			setResyncing(true);
			setSyncNote({ kind: "info", text: "Syncing connected accounts…" });
			try {
				const summary = await resyncAccounts(userId);
				setSyncNote(
					summary.accounts > 0
						? { kind: "info", text: describeResync(summary) }
						: null,
				);
			} catch (err) {
				setSyncNote({
					kind: "err",
					text: `Could not resync accounts: ${(err as Error).message}`,
				});
			} finally {
				setResyncing(false);
			}
		}
		reload();
	};

	/** Games the batch button can start, scoped to the page on screen. */
	const unanalysed = useMemo(
		() =>
			(page?.data ?? [])
				.filter(
					(game) =>
						game.analysisStatus !== "COMPLETED" &&
						game.analysisStatus !== "PENDING" &&
						game.analysisStatus !== "RUNNING",
				)
				.slice(0, 10),
		[page],
	);

	const analyseRecent = async () => {
		if (unanalysed.length === 0 || !page) return;
		setQueueing(true);
		setBatchError(null);
		setBatch(null);
		const ids = unanalysed.map((g) => g.id);
		// Subscribe before queueing: a cache-hit run can finish inside the
		// post-queue reload below, and its terminal event must already have
		// a listener or the row sits on "Queued" until a manual refresh.
		watch(ids);
		try {
			const result = await startBatchAnalysis(ids);
			setBatch(result);
			// One deliberate refresh so the badges flip to Queued now; the
			// socket watch brings every later change (completion included).
			// Polling is not restored.
			reload();
		} catch (err) {
			unwatch(ids);
			setBatchError((err as Error).message);
		} finally {
			setQueueing(false);
		}
	};

	const onPaginationChange = (updater: Parameters<typeof setPagination>[0]) => {
		const next =
			typeof updater === "function" ? updater(pagination) : updater;
		if (next.pageSize !== pageSize) {
			setPagination({ pageIndex: 0, pageSize: next.pageSize });
			setCursors([null]);
			return;
		}
		setPagination(next);
	};

	const onSortingChange = (updater: Parameters<typeof setSorting>[0]) => {
		const next = typeof updater === "function" ? updater(sorting) : updater;
		// The server has exactly one order; never leave the table "unsorted"
		// while the rows still arrive in the previous direction.
		setSorting(next.length > 0 ? next : [{ id: "playedAt", desc: true }]);
		resetPage();
	};

	const signedOut = !userId;
	const unlinked = !signedOut && !hydrating && accounts.length === 0;

	if (signedOut || unlinked) {
		return (
			<div className="flex flex-col gap-4">
				<EmptyState
					title={signedOut ? "Sign in to see your games" : "No linked account yet"}
					body={
						signedOut
							? "Your library is private to your account. Sign in from the top bar, then connect chess.com or Lichess."
							: "GML reads your games from chess.com or Lichess. Connect a public username to import them: no password, ever."
					}
					action={
						signedOut ? undefined : (
							<Link href="/settings">
								<Button size="sm" variant="primary">
									Connect a platform
								</Button>
							</Link>
						)
					}
				/>

				<Panel>
					<PanelHeader
						action={
							<Link href="/analyze">
								<span className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
									Open study game
									<Icon path={mdiChevronRight} size="0.75rem" className="shrink-0" />
								</span>
							</Link>
						}
					>
						Archive
					</PanelHeader>
					<PanelBody className="px-0 py-0">
						<DataTable
							columns={gameColumns}
							data={SAMPLE_ROWS}
							label="Sample games"
							searchPlaceholder="Search sample opening"
							enableClientSearch
							enableSorting
							notice={
								<SampleNotice>
									Synthetic games shown for layout only. No account is
									connected and nothing here is a real player&apos;s record.
								</SampleNotice>
							}
						/>
					</PanelBody>
				</Panel>
			</div>
		);
	}

	const accountLabel = accounts
		.map(
			(account) =>
				`${account.platform === "CHESS_COM" ? "chess.com" : "Lichess"} · ${account.username}`,
		)
		.join(" + ");

	return (
		<div className="flex flex-col gap-4">
			<Panel>
				<PanelHeader
					action={
						<div className="flex items-center gap-2">
							<Button
								size="sm"
								onClick={analyseRecent}
								disabled={
									queueing || unanalysed.length === 0 || loading || resyncing
								}
								title={
									unanalysed.length === 0
										? "Every game on this page is analysed or already queued"
										: `Queue the ${unanalysed.length} most recent unanalysed game(s) on this page`
								}
							>
								{queueing
									? "Queueing…"
									: `Analyse ${unanalysed.length || ""}`.trim()}
							</Button>
							<Button
								size="sm"
								onClick={() => void refreshLibrary()}
								disabled={loading || resyncing}
							>
								<Icon path={mdiRefresh} size="0.8125rem" className="shrink-0" />
								{resyncing ? "Syncing…" : loading ? "Loading…" : "Refresh"}
							</Button>
						</div>
					}
				>
					{accountLabel ? `Games · ${accountLabel}` : "Games"}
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
								Queued {batch.queued} game(s) for analysis. The queue runs one
								at a time; each row&apos;s status and graph update here as
								its run finishes.
							</Message>
						</div>
					)}
					{batchError && (
						<div className="px-4 pt-4">
							<Message kind="err">{batchError}</Message>
						</div>
					)}
					{syncNote && (
						<div className="px-4 pt-4">
							<Message kind={syncNote.kind === "err" ? "err" : "info"}>
								{syncNote.text}
							</Message>
						</div>
					)}

					{loading && page === null ? (
						<div className="flex flex-col gap-2 p-4">
							{[0, 1, 2, 3, 4].map((i) => (
								<Skeleton key={i} className="h-9" />
							))}
						</div>
					) : (
						<>
						<AccuracyStrip
							games={page?.data ?? []}
							usernames={accounts.map((account) => account.username)}
						/>
						<DataTable
							columns={gameColumns}
							data={page?.data ?? []}
							label="Game library"
							onRowClick={(game) => {
								const href = `/analyze?gameId=${game.id}`;
								// Shared element transition where the View
								// Transitions API exists; a plain navigation
								// otherwise (M58).
								const doc = document as Document & {
									startViewTransition?: (
										callback: () => void,
									) => unknown;
								};
								if (doc.startViewTransition) {
									doc.startViewTransition(() =>
										router.push(href),
									);
								} else {
									router.push(href);
								}
							}}
							loading={loading}
							search={{
								value: query,
								onChange: setQuery,
								placeholder: "Search opening",
								label: "Search games by opening",
							}}
							toolbar={
								<>
									<label className="flex items-center gap-1.5 text-xs text-dim">
										Platform
										<select
											value={platform}
											onChange={(e) => {
												setPlatform(e.target.value as PlatformFilter);
												resetPage();
											}}
											aria-label="Filter by platform"
											className="h-7 rounded-[var(--radius-control)] border border-seam bg-inset px-1 text-xs text-ink"
										>
											<option value="all">All</option>
											<option value="CHESS_COM">chess.com</option>
											<option value="LICHESS">Lichess</option>
										</select>
									</label>
									<Segmented
										label="Time class"
										options={SPEEDS}
										value={speedFilter}
										onChange={(value) => {
											setSpeedFilter(value);
											resetPage();
										}}
									/>
									<label className="flex items-center gap-1.5 text-xs text-dim">
										Result
										<select
											value={resultFilter}
											onChange={(e) => {
												setResultFilter(e.target.value as ResultFilter);
												resetPage();
											}}
											aria-label="Filter by result"
											className="h-7 rounded-[var(--radius-control)] border border-seam bg-inset px-1 text-xs text-ink"
										>
											{RESULTS.map((option) => (
												<option key={option.id} value={option.id}>
													{option.label}
												</option>
											))}
										</select>
									</label>
								</>
							}
							enableSorting
							manualSorting
							sortingState={sorting}
							onSortingChange={onSortingChange}
							enableSelection
							getRowId={(game) => game.id}
							pagination={{
								mode: "manual",
								state: pagination,
								pageCount: null,
								canNext: Boolean(page?.nextCursor),
								onPaginationChange,
							}}
							empty={
								<span className="flex flex-col items-center gap-2">
									{openingQuery ||
									speedFilter !== "all" ||
									resultFilter !== "all" ||
									platform !== "all"
										? "No games match these filters."
										: "No games imported yet. Sync an account from Settings."}
									{(openingQuery ||
										speedFilter !== "all" ||
										resultFilter !== "all" ||
										platform !== "all") && (
										<Button
											size="sm"
											onClick={() => {
												setQuery("");
												setOpeningQuery("");
												setSpeedFilter("all");
												setResultFilter("all");
												setPlatform("all");
												resetPage();
											}}
										>
											Clear filters
										</Button>
									)}
								</span>
							}
						/>
						</>
					)}
				</PanelBody>
			</Panel>
		</div>
	);
}

export default GameLibrary;
