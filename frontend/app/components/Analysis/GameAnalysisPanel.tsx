"use client";

import { useEffect, useState } from "react";
import {
	Button,
	Message,
	Panel,
	PanelBody,
	PanelHeader,
	Spinner,
} from "@/app/components/ui";
import {
	cancelAnalysis,
	fetchStoredAnalysis,
	requestAnalysis,
} from "@/app/lib/analysisApi";
import { applyStoredAnalysis } from "@/app/lib/applyStoredAnalysis";
import { useAnalysisStore } from "@/app/store/analysisStore";
import { ensureSocket } from "@/app/utils/socket";

/** How often to re-read a run that is in flight server-side. */
const POLL_MS = 4_000;
/** ~10 minutes of polling; the server ages a dead run out after 15. */
const MAX_POLLS = 150;

type RunProgress = {
	phase: "queued" | "running";
	done: number;
	total: number;
};

function formatAccuracy(value: number | null): string {
	return value === null || value === undefined
		? "Not available"
		: `${value.toFixed(1)}%`;
}

/** The estimated rating, or the honest missing value for a short sample. */
function formatRating(value: number | null | undefined): string {
	return value === null || value === undefined
		? "Not available"
		: `${Math.round(value)}`;
}

/**
 * One honest progress line for every state a run can be in. `done/total` comes
 * from the server; when it is absent the bar is indeterminate instead of
 * inventing a percentage. It is announced politely so a screen reader hears
 * the move count without interrupting navigation.
 */
function RunProgressBar({
	phase,
	done,
	total,
	depth,
}: RunProgress & { depth: number }) {
	const pct =
		total > 0 ? Math.min(100, Math.round((done / total) * 100)) : null;
	const label =
		phase === "queued"
			? "Queued"
			: pct === null
				? "Starting"
				: `Move ${done} of ${total}`;
	const detail =
		phase === "queued"
			? "Waiting for the analysis worker. Live updates arrive over the socket; HTTP polling is the fallback."
			: pct === null
				? `Stockfish is picking up the game at depth ${depth}.`
				: `${done} of ${total} moves scored (${pct}%). Live updates arrive over the socket; HTTP polling is the fallback.`;

	return (
		<div className="flex flex-col gap-1.5" aria-live="polite">
			<div className="flex items-baseline justify-between gap-3">
				<span className="text-xs font-medium text-ink">{label}</span>
				<span className="font-mono text-[11px] text-dim">
					{phase === "queued"
						? "waiting"
						: pct === null
							? "Not available"
							: `${pct}%`}
				</span>
			</div>
			<div
				role="progressbar"
				aria-label="Game analysis progress"
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={pct ?? undefined}
				aria-valuetext={label}
				className="h-1.5 w-full overflow-hidden rounded-full bg-inset"
			>
				<div
					className={
						pct === null
							? "h-full w-1/3 skeleton-breath rounded-full bg-accent"
							: "h-full rounded-full bg-accent transition-[width] duration-[var(--duration-slow)]"
					}
					style={pct === null ? undefined : { width: `${pct}%` }}
				/>
			</div>
			<p className="text-[11px] leading-relaxed text-dim">{detail}</p>
		</div>
	);
}

/**
 * Runs Stockfish over the game opened from the library and renders what the
 * server persisted. Hydrating `evals` here is what makes the graph, the
 * severity dots and the review panel survive a reload without asking the
 * engine per click.
 *
 * The start request goes over the authenticated socket when one is connected;
 * HTTP remains the fallback, and both enter the same server queue. Progress is
 * advisory. The stored row is always the source of truth, so a dropped
 * socket or progress event cannot leave a finished run looking active.
 *
 * Every branch reads the stored status, so a queued, running or failed analysis
 * never borrows the accuracy numbers of an earlier completed run.
 */
export function GameAnalysisPanel() {
	const sourceGameId = useAnalysisStore((s) => s.sourceGameId);
	const analysis = useAnalysisStore((s) => s.analysis);
	const loading = useAnalysisStore((s) => s.analysisLoading);
	const error = useAnalysisStore((s) => s.analysisError);
	const setLoading = useAnalysisStore((s) => s.setAnalysisLoading);
	const setError = useAnalysisStore((s) => s.setAnalysisError);
	/** Live progress from `game:{gameId}`, when the socket is connected. */
	const [progress, setProgress] = useState<RunProgress | null>(null);

	const inProgress =
		analysis?.status === "PENDING" || analysis?.status === "RUNNING";

	/**
	 * A run started by another tab (or one whose response never made it back)
	 * exists only as a row on the server. Poll it, so "running" becomes the real
	 * result or failure instead of sitting there forever.
	 */
	useEffect(() => {
		if (!sourceGameId || !inProgress || loading) return;
		const gameId = sourceGameId;
		let cancelled = false;
		let polls = 0;
		const timer = setInterval(async () => {
			if (++polls > MAX_POLLS) {
				clearInterval(timer);
				if (!cancelled) {
					setError(
						"Analysis is still marked as running: it may have been interrupted. Run it again for a fresh result.",
					);
				}
				return;
			}
			const stored = await fetchStoredAnalysis(gameId);
			if (cancelled) return;
			if (useAnalysisStore.getState().sourceGameId !== gameId) return;
			if (stored.kind === "found") {
				applyStoredAnalysis(stored.analysis);
				if (
					stored.analysis.status !== "PENDING" &&
					stored.analysis.status !== "RUNNING"
				) {
					setProgress(null);
				}
			} else if (stored.kind === "error") {
				// Stop polling on an auth/outage answer: repeating the request
				// cannot fix it, and the panel must say what happened.
				clearInterval(timer);
				setError(stored.message);
			}
		}, POLL_MS);
		return () => {
			cancelled = true;
			clearInterval(timer);
		};
	}, [sourceGameId, inProgress, loading, setError]);

	/**
	 * Join this game's room while the workspace is open. Progress events are
	 * advisory: the row remains the source of truth, and terminal events just
	 * trigger the same refresh the poll would do.
	 */
	useEffect(() => {
		if (!sourceGameId) return;
		const gameId = sourceGameId;
		let active = true;

		const refresh = async () => {
			const stored = await fetchStoredAnalysis(gameId);
			if (!active) return;
			if (useAnalysisStore.getState().sourceGameId !== gameId) return;
			if (stored.kind === "found") applyStoredAnalysis(stored.analysis);
			else if (stored.kind === "error") setError(stored.message);
		};

		// The handshake carries the session token; progress is owner-only.
		const sock = ensureSocket();
		const subscribe = () => sock.emit("analyze:subscribe", { gameId });
		if (sock.connected) subscribe();
		sock.on("connect", subscribe);

		const onQueued = (payload: { gameId?: string; depth?: number }) => {
			if (payload?.gameId !== gameId) return;
			setProgress({ phase: "queued", done: 0, total: 0 });
		};

		const onProgress = (payload: {
			gameId?: string;
			done?: number;
			total?: number;
			phase?: string;
		}) => {
			if (payload?.gameId !== gameId) return;
			setProgress({
				phase: payload.phase === "queued" ? "queued" : "running",
				done: payload.done ?? 0,
				total: payload.total ?? 0,
			});
		};

		const onComplete = async (payload: { gameId?: string }) => {
			if (payload?.gameId !== gameId) return;
			setProgress(null);
			await refresh();
		};

		const onFailed = async (payload: {
			gameId?: string;
			message?: string;
		}) => {
			if (payload?.gameId !== gameId) return;
			setProgress(null);
			if (payload.message) setError(payload.message);
			await refresh();
		};

		const onCancelled = async (payload: { gameId?: string }) => {
			if (payload?.gameId !== gameId) return;
			setProgress(null);
			await refresh();
		};

		sock.on("analyze:queued", onQueued);
		sock.on("analyze:progress", onProgress);
		sock.on("analyze:complete", onComplete);
		sock.on("analyze:failed", onFailed);
		sock.on("analyze:cancelled", onCancelled);

		return () => {
			active = false;
			sock.off("connect", subscribe);
			sock.off("analyze:queued", onQueued);
			sock.off("analyze:progress", onProgress);
			sock.off("analyze:complete", onComplete);
			sock.off("analyze:failed", onFailed);
			sock.off("analyze:cancelled", onCancelled);
			sock.emit("analyze:unsubscribe", { gameId });
		};
	}, [sourceGameId, setError]);

	if (!sourceGameId) return null;

	const run = async () => {
		const gameId = sourceGameId;
		setLoading(true);
		setError(null);
		setProgress({ phase: "queued", done: 0, total: 0 });
		try {
			const stored = await requestAnalysis(gameId, 16);
			// Another game may have been loaded while Stockfish was running;
			// its analysis must not land on the board now on screen.
			if (useAnalysisStore.getState().sourceGameId !== gameId) return;
			applyStoredAnalysis(stored);
			if (stored.status !== "PENDING" && stored.status !== "RUNNING") {
				setProgress(null);
			}
		} catch (err) {
			setError((err as Error).message);
			// The failure was recorded server-side (or the run finished after
			// the response was lost). Show what is actually stored instead of
			// keeping the summary that was on screen when the request started.
			const stored = await fetchStoredAnalysis(gameId);
			if (useAnalysisStore.getState().sourceGameId !== gameId) return;
			if (stored.kind === "found") {
				applyStoredAnalysis(stored.analysis);
				if (
					stored.analysis.status !== "PENDING" &&
					stored.analysis.status !== "RUNNING"
				) {
					setProgress(null);
				}
			} else if (stored.kind === "error") setError(stored.message);
		} finally {
			setLoading(false);
		}
	};

	const cancel = async () => {
		const gameId = sourceGameId;
		setError(null);
		try {
			const result = await cancelAnalysis(gameId);
			if (!result.cancelled) {
				setError("That analysis was already finished or stopped.");
			}
		} catch (err) {
			setError((err as Error).message);
		}
	};

	const completed = analysis?.status === "COMPLETED";
	const failed = analysis?.status === "FAILED";
	const cancelled = analysis?.status === "CANCELLED";
	const active = loading || inProgress;
	const shownProgress: RunProgress = progress ?? {
		phase: analysis?.status === "RUNNING" ? "running" : "queued",
		done: 0,
		total: 0,
	};
	const shownPct =
		shownProgress.total > 0
			? Math.round((shownProgress.done / shownProgress.total) * 100)
			: null;

	return (
		<Panel>
			<PanelHeader
				action={
					active ? (
						<span className="flex items-center gap-1.5 text-[11px] text-dim">
							<Spinner
								size="sm"
								label={loading ? "Starting analysis" : "Analysis running"}
							/>
							{shownProgress.phase === "queued"
								? "queued"
								: shownPct === null
									? "running"
									: `${shownPct}%`}
						</span>
					) : completed && analysis ? (
						<span className="text-[11px] text-dim">
							depth {analysis.depth}
						</span>
					) : null
				}
			>
				Game analysis
			</PanelHeader>
			<PanelBody className="flex flex-col gap-3">
				{active ? (
					<>
						<RunProgressBar
							phase={shownProgress.phase}
							done={shownProgress.done}
							total={shownProgress.total}
							depth={analysis?.depth ?? 16}
						/>
						{inProgress && (
							<div>
								<Button size="sm" onClick={cancel}>
									Cancel analysis
								</Button>
							</div>
						)}
					</>
				) : completed && analysis ? (
					<>
						<dl className="divide-y divide-seam border-y border-seam">
							{(
								[
									["White accuracy", formatAccuracy(analysis.accuracyWhite)],
									["Black accuracy", formatAccuracy(analysis.accuracyBlack)],
									["White rating (est.)", formatRating(analysis.ratingWhite)],
									["Black rating (est.)", formatRating(analysis.ratingBlack)],
									["Blunders", String(analysis.blunderCount)],
									["Mistakes", String(analysis.mistakeCount)],
									["Inaccuracies", String(analysis.inaccuracyCount)],
								] as const
							).map(([label, value]) => (
								<div
									key={label}
									className="flex items-center justify-between py-1.5"
								>
									<dt className="text-xs text-dim">{label}</dt>
									<dd className="font-mono text-xs text-ink">{value}</dd>
								</div>
							))}
						</dl>
						<p className="text-[11px] leading-relaxed text-dim">
							The rating estimate comes from each player&apos;s average
							centipawn loss in this game at depth {analysis.depth}. It is
							a single game estimate, not a platform rating.
						</p>
						<div className="flex items-center gap-2">
							<Button size="sm" onClick={run}>
								Re-run analysis
							</Button>
							<span className="text-[11px] text-dim">
								stored on the server
							</span>
						</div>
					</>
				) : cancelled && analysis ? (
					<>
						<p className="text-sm text-muted">
							Analysis was cancelled, so no results were kept. Run it
							again whenever you are ready.
						</p>
						<div>
							<Button size="sm" variant="primary" onClick={run}>
								Run analysis
							</Button>
						</div>
					</>
				) : failed && analysis ? (
					<>
						<p className="text-sm text-muted">
							{analysis.completedAt
								? "The last run failed. Results from the previous completed run are still stored but are not shown: re-run to refresh them."
								: "The last run failed before it produced any results. Try again to re-run it."}
						</p>
						<div>
							<Button size="sm" variant="primary" onClick={run}>
								Retry analysis
							</Button>
						</div>
					</>
				) : (
					<>
						<p className="text-sm text-muted">
							Run Stockfish over this game once and every move keeps its
							score: the eval graph, the severity dots, the numbers here
							and a short engine note per move survive a reload.
						</p>
						<div>
							<Button size="sm" variant="primary" onClick={run}>
								Run analysis
							</Button>
						</div>
					</>
				)}
				{error && <Message kind="err">{error}</Message>}
			</PanelBody>
		</Panel>
	);
}

export default GameAnalysisPanel;
