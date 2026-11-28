"use client";

import { useEffect } from "react";
import {
	Button,
	Message,
	Panel,
	PanelBody,
	PanelHeader,
	Spinner,
} from "@/app/components/ui";
import { fetchStoredAnalysis, runAnalysis } from "@/app/lib/analysisApi";
import { applyStoredAnalysis } from "@/app/lib/applyStoredAnalysis";
import { useAnalysisStore } from "@/app/store/analysisStore";

/** How often to re-read a run that is in flight server-side. */
const POLL_MS = 4_000;
/** ~10 minutes, the same budget the run request itself gets. */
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
			if (cancelled || !stored) return;
			if (useAnalysisStore.getState().sourceGameId !== gameId) return;
			applyStoredAnalysis(stored);
		}, POLL_MS);
		return () => {
			cancelled = true;
			clearInterval(timer);
		};
	}, [sourceGameId, inProgress, loading, setError]);

	if (!sourceGameId) return null;

	const run = async () => {
		const gameId = sourceGameId;
		setLoading(true);
		setError(null);
		try {
			const stored = await runAnalysis(gameId, 16);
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
			if (stored) applyStoredAnalysis(stored);
		} finally {
			setLoading(false);
		}
	};

	const completed = analysis?.status === "COMPLETED";
	const failed = analysis?.status === "FAILED";

	return (
		<Panel>
			<PanelHeader
				action={
					loading ? (
						<span className="flex items-center gap-1.5 text-[11px] text-dim">
							<Spinner size="sm" label="Analyzing" />
							running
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
						Stockfish is scoring every move at depth 16. A full game can
						take a minute — the eval graph and move dots fill in when it
						finishes.
					</p>
				) : inProgress ? (
					<p className="text-sm text-muted">
						{analysis?.status === "PENDING"
							? "Queued — waiting for the analysis worker. This panel updates on its own."
							: "Stockfish is still scoring this game. This panel updates on its own when the run finishes."}
					</p>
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
