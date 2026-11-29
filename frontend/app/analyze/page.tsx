"use client";

import { Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { Chess } from "chess.js";
import { AnalysisWorkspace } from "@/app/components/Analysis/AnalysisWorkspace";
import { api } from "@/app/lib/api";
import { fetchStoredAnalysis } from "@/app/lib/analysisApi";
import { applyStoredAnalysis } from "@/app/lib/applyStoredAnalysis";
import { loadSampleGame } from "@/app/lib/sampleGame";
import { useAnalysisStore } from "@/app/store/analysisStore";

function AnalyzeInner() {
	const searchParams = useSearchParams();
	const gameId = searchParams.get("gameId");
	const loadMoves = useAnalysisStore((s) => s.loadMoves);
	const moves = useAnalysisStore((s) => s.moves);
	const setSourceGameId = useAnalysisStore((s) => s.setSourceGameId);
	const setGameDetails = useAnalysisStore((s) => s.setGameDetails);
	const setAnalysisError = useAnalysisStore((s) => s.setAnalysisError);

	/**
	 * Load the game and any analysis the server already stored for it in one
	 * pass, so the graph and move dots appear without a per-click engine call.
	 */
	useEffect(() => {
		if (!gameId) return;
		let cancelled = false;
		(async () => {
			try {
				const [game, stored] = await Promise.all([
					api.getGame(gameId),
					fetchStoredAnalysis(gameId),
				]);
				if (cancelled) return;
				const chess = new Chess();
				chess.loadPgn(game.pgn);
				const history = chess.history();
				loadMoves(history);
				setSourceGameId(gameId);
				setGameDetails(game);
				// Only a completed run may colour the graph; a failed run can leave
				// stale move rows behind, and a running one has no results yet.
				if (stored.kind === "found") applyStoredAnalysis(stored.analysis);
				else if (stored.kind === "error") setAnalysisError(stored.message);
			} catch {
				// Backend unavailable — stay on the manual import flow.
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [gameId, loadMoves, setSourceGameId, setGameDetails, setAnalysisError]);

	/**
	 * With nothing asked for and nothing loaded, put the study game on the
	 * board rather than showing an empty instrument. It is labelled as sample
	 * everywhere it appears, and any real game the player loads replaces it.
	 */
	useEffect(() => {
		if (gameId || moves.length > 0) return;
		loadSampleGame();
	}, [gameId, moves.length]);

	return <AnalysisWorkspace />;
}

export default function AnalyzePage() {
	return (
		<div className="mx-auto w-full max-w-[1320px] px-4 py-6 sm:px-6">
			<Suspense fallback={<div className="h-96" />}>
				<AnalyzeInner />
			</Suspense>
		</div>
	);
}
