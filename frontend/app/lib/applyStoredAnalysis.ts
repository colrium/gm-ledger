import type { StoredAnalysis } from "./analysisApi";
import { evalRecordFromAnalysis } from "./evalMath";
import { useAnalysisStore } from "@/app/store/analysisStore";

/**
 * Write a fetched analysis row into the store.
 *
 * Evals are hydrated only for a COMPLETED run: a FAILED row can still carry
 * the previous run's move rows server-side, and a PENDING/RUNNING row has no
 * results yet. Rendering either one would present an unfinished run as a
 * finished analysis.
 *
 * Anything that is not COMPLETED also *clears* evals: a re-run that fails must
 * not leave the previous run's graph and severity dots on screen under a
 * "failed" panel. The board can then only show what the engine actually
 * produced this time.
 */
export function applyStoredAnalysis(stored: StoredAnalysis): void {
	const { moves, setAnalysis, mergeEvals } = useAnalysisStore.getState();
	setAnalysis(stored);
	if (stored.status === "COMPLETED" && stored.moves.length > 0) {
		mergeEvals(evalRecordFromAnalysis(moves, stored.moves));
		return;
	}
	useAnalysisStore.setState({ evals: {} });
}
