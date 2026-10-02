"use client";

import { Chess } from "chess.js";
import dynamic from "next/dynamic";
import { useMemo } from "react";
import { Chessboard } from "@/app/components/Chessboard/Chessboard";
import { EvalBar } from "./EvalBar";
import { BestMoveArrow } from "./BestMoveArrow";
import { MoveNav } from "./MoveNav";
import { PgnImport } from "./PgnImport";
import { useAnalysisStore } from "@/app/store/analysisStore";
import { usePositionAnalysis } from "@/app/hooks/usePositionAnalysis";
import { Card, CardBody, CardHeader, Spinner } from "@/app/components/ui";

// The eval graph is only meaningful once a game is loaded, so keep it out of
// the initial analysis bundle and stream it in behind a skeleton.
const EvalGraph = dynamic(() => import("./EvalGraph").then((m) => m.EvalGraph), {
	ssr: false,
	loading: () => (
		<div className="flex h-24 items-center justify-center">
			<Spinner size="sm" label="Loading eval graph" />
		</div>
	),
});

const CLASS_LABELS: Record<string, string> = {
	BEST: "Best",
	EXCELLENT: "Excellent",
	GOOD: "Good",
	INACCURACY: "Inaccuracy",
	MISTAKE: "Mistake",
	BLUNDER: "Blunder",
};

/** Threshold-based classification for the currently displayed move. */
function classify(loss: number): string {
	if (loss < 10) return "BEST";
	if (loss < 25) return "EXCELLENT";
	if (loss < 50) return "GOOD";
	if (loss < 100) return "INACCURACY";
	if (loss < 250) return "MISTAKE";
	return "BLUNDER";
}

export function AnalysisWorkspace() {
	const { moves, currentPly, fenAtPly, evals, orientation } =
		useAnalysisStore();
	const { evalAfter, bestMoveForCurrent, lossForCurrentMove, analyzing } =
		usePositionAnalysis();

	// Graph points: eval after each ply.
	const points = useMemo(
		() =>
			moves.map((san, i) => ({
				ply: i + 1,
				san,
				evalPawns: evals[i + 1]?.evalPawns ?? evals[i]?.evalPawns ?? 0,
			})),
		[moves, evals],
	);

	// SAN of the move leading into the displayed position.
	const currentSan = currentPly > 0 ? moves[currentPly - 1] : null;
	const classification = currentPly > 0 ? classify(lossForCurrentMove) : null;

	// Legal-move dots are off in view mode; board is controlled via `position`.
	const lastMoveSquares = useMemo(() => {
		if (currentPly === 0) return [];
		try {
			const chess = new Chess();
			for (let i = 0; i < currentPly - 1; i++) chess.move(moves[i]);
			const move = chess.move(moves[currentPly - 1]);
			return move ? [move.from, move.to] : [];
		} catch {
			return [];
		}
	}, [moves, currentPly]);

	return (
		<div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
			{/* Board column. On narrow screens the eval bar drops below the board
			    so the board keeps the full viewport width. The column needs a
			    definite width for the fluid board to resolve against. */}
			<div className="flex w-full max-w-[640px] flex-col items-center gap-3 sm:flex-row sm:items-stretch">
				<EvalBar evalPawns={evalAfter} />
				<div className="relative w-full min-w-0 max-w-full">
					<Chessboard
						position={fenAtPly}
						orientation={orientation}
						highlightedSquares={lastMoveSquares}
						showCoordinates
					/>
					<BestMoveArrow bestMoveUci={bestMoveForCurrent} orientation={orientation} />
				</div>
			</div>

			{/* Side panel */}
			<div className="space-y-4">
				<Card>
					<CardHeader>Import</CardHeader>
					<CardBody>
						<PgnImport />
					</CardBody>
				</Card>

				<Card>
					<CardHeader>
						Review{" "}
						{analyzing && (
							<span className="ml-2 text-[10px] font-normal text-[#81b64c]">
								● engine thinking
							</span>
						)}
					</CardHeader>
					<CardBody className="space-y-3">
						{currentSan && classification ? (
							<div className="flex items-center justify-between text-sm">
								<span className="font-mono font-bold text-neutral-800 dark:text-neutral-100">
									{Math.ceil(currentPly / 2)}
									{currentPly % 2 === 1 ? "." : "…"} {currentSan}
								</span>
								<span
									className={`rounded px-2 py-0.5 text-xs font-bold ${
										classification === "BLUNDER"
											? "bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-300"
											: classification === "MISTAKE"
												? "bg-orange-100 text-orange-700 dark:bg-orange-900 dark:text-orange-300"
												: classification === "INACCURACY"
													? "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300"
													: "bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300"
									}`}
								>
									{CLASS_LABELS[classification]} · −{lossForCurrentMove}cp
								</span>
							</div>
						) : (
							<p className="text-xs text-neutral-400">
								Starting position — press ▶ to step through.
							</p>
						)}
						<EvalGraph points={points} currentPly={currentPly - 1} />
					</CardBody>
				</Card>

				<Card>
					<CardHeader>Navigation</CardHeader>
					<CardBody>
						<MoveNav />
					</CardBody>
				</Card>
			</div>
		</div>
	);
}

export default AnalysisWorkspace;
