"use client";

import { Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { Chess } from "chess.js";
import { AnalysisWorkspace } from "@/app/components/Analysis/AnalysisWorkspace";
import { api } from "@/app/lib/api";
import { useAnalysisStore } from "@/app/store/analysisStore";

function AnalyzeInner() {
	const searchParams = useSearchParams();
	const gameId = searchParams.get("gameId");
	const loadMoves = useAnalysisStore((s) => s.loadMoves);
	const moves = useAnalysisStore((s) => s.moves);

	useEffect(() => {
		if (!gameId || moves.length > 0) return;
		let cancelled = false;
		(async () => {
			try {
				const game = await api.getGame(gameId);
				if (cancelled) return;
				const chess = new Chess();
				chess.loadPgn(game.pgn);
				loadMoves(chess.history());
			} catch {
				// Backend unavailable — stay on the manual import flow.
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [gameId, moves.length, loadMoves]);

	return <AnalysisWorkspace />;
}

export default function AnalyzePage() {
	return (
		<div className="mx-auto max-w-6xl">
			<h1 className="mb-4 text-2xl font-extrabold text-neutral-900 dark:text-neutral-50">
				Analysis Workspace
			</h1>
			<Suspense>
				<AnalyzeInner />
			</Suspense>
		</div>
	);
}
