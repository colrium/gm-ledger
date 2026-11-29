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
	startAnalysis,
} from "@/app/lib/analysisApi";
import { applyStoredAnalysis } from "@/app/lib/applyStoredAnalysis";
import { useAnalysisStore } from "@/app/store/analysisStore";
import { ensureSocket } from "@/app/utils/socket";

/** How often to re-read a run that is in flight server-side. */
const POLL_MS = 4_000;
/** ~10 minutes of polling; the server ages a dead run out after 15. */
const MAX_POLLS = 150;

function formatAccuracy(value: number | null): string {
	return value === null || value === undefined ? "—" : `${value.toFixed(1)}%`;
}

/**
 * Runs Stockfish over the game opened from the library and renders what the
 * server persisted. Hydrating `evals` here is what makes the graph, the
 * severity dots and the review panel survive a reload without asking the
 * engine per click.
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
	/** Per-ply progress from `game:{gameId}`, when the socket is connected. */
	const [progress, setProgress] = useState<{
		done: number;
		total: number;
	} | null>(null);

	const inProgress =
		analysis?.status === "PENDING" || analysis?.status === "RUNNING";

	/**
	 * A run started by another tab (or one whose response never made it back)
	 * exists only as a row on the server. Poll it, so "running" becomes the real
	 * result — or the failure — instead of sitting there forever.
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
						"Analysis is still marked as running — it may have been interrupted. Run it again for a fresh result.",
					);
				}
				return;
			}
			const stored = await fetchStoredAnalysis(gameId);
			if (cancelled) return;
			if (useAnalysisStore.getState().sourceGameId !== gameId) return;
			if (stored.kind === "found") applyStoredAnalysis(stored.analysis);
			else if (stored.kind === "error") {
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
	 * Join this game's progress room while the workspace is open. Progress
	 * events are advisory: the row remains the source of truth, and
	 * `analyze:complete` just triggers the same refresh the poll would do.
	 */
	useEffect(() => {
		if (!sourceGameId) return;
		const gameId = sourceGameId;
		let active = true;

		// The handshake carries the session token; progress is owner-only.
		const sock = ensureSocket();
		const subscribe = () => sock.emit("analyze:subscribe", { gameId });
		if (sock.connected) subscribe();
		sock.on("connect", subscribe);

		const onProgress = (payload: {
			gameId?: string;
			done?: number;
			total?: number;
		}) => {
			if (payload?.gameId !== gameId) return;
			setProgress({ done: payload.done ?? 0, total: payload.total ?? 0 });
		};

		const onComplete = async (payload: { gameId?: string }) => {
			if (payload?.gameId !== gameId) return;
			setProgress(null);
			const stored = await fetchStoredAnalysis(gameId);
			if (!active) return;
			if (useAnalysisStore.getState().sourceGameId !== gameId) return;
			if (stored.kind === "found") applyStoredAnalysis(stored.analysis);
		};

		sock.on("analyze:progress", onProgress);
		sock.on("analyze:complete", onComplete);

		return () => {
			active = false;
			sock.off("connect", subscribe);
			sock.off("analyze:progress", onProgress);
			sock.off("analyze:complete", onComplete);
			sock.emit("analyze:unsubscribe", { gameId });
		};
	}, [sourceGameId]);

	if (!sourceGameId) return null;

	const run = async () => {
		const gameId = sourceGameId;
		setLoading(true);
		setError(null);
		setProgress(null);
		try {
			const stored = await startAnalysis(gameId, 16);
			// Another game may have been loaded while Stockfish was running;
			// its analysis must not land on the board now on screen.
			if (useAnalysisStore.getState().sourceGameId !== gameId) return;
			applyStoredAnalysis(stored);
		} catch (err) {
			setError((err as Error).message);
			// The failure was recorded server-side (or the run finished after
			// the response was lost). Show what is actually stored instead of
			// keeping the summary that was on screen when the request started.
			const stored = await fetchStoredAnalysis(gameId);
			if (useAnalysisStore.getState().sourceGameId !== gameId) return;
			if (stored.kind === "found") applyStoredAnalysis(stored.analysis);
			else if (stored.kind === "error") setError(stored.message);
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

	return (
		<Panel>
			<PanelHeader
				action={
					loading ? (
						<span className="flex items-center gap-1.5 text-[11px] text-dim">
							<Spinner size="sm" label="Analyzing" />
							{progress
								? `${progress.done}/${progress.total}`
								: "starting"}
						</span>
					) : inProgress ? (
						<span className="flex items-center gap-1.5 text-[11px] text-dim">
							<Spinner size="sm" label="Analysis running" />
							{analysis?.status === "PENDING" ? "queued" : "running"}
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
				{loading ? (
					<p className="text-sm text-muted">
						{progress
							? `Scoring move ${progress.done} of ${progress.total} at depth 16.`
							: "The run is queued. Stockfish scores every move at depth 16; a full game can take a minute."}{" "}
						The eval graph and move dots fill in when it finishes.
					</p>
				) : inProgress ? (
					<>
						<p className="text-sm text-muted">
							{analysis?.status === "PENDING"
								? "Queued — waiting for the analysis worker. This panel updates on its own."
								: `Stockfish is still scoring this game${
										progress
											? ` (move ${progress.done} of ${progress.total})`
											: ""
									}. This panel updates on its own when the run finishes.`}
						</p>
						<div>
							<Button size="sm" onClick={cancel}>
								Cancel analysis
							</Button>
						</div>
					</>
				) : completed && analysis ? (
					<>
						<dl className="divide-y divide-seam border-y border-seam">
							{(
								[
									["White accuracy", formatAccuracy(analysis.accuracyWhite)],
									["Black accuracy", formatAccuracy(analysis.accuracyBlack)],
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
								? "The last run failed. Results from the previous completed run are still stored but are not shown — re-run to refresh them."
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
							score — the eval graph, the severity dots and the numbers
							here survive a reload.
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
