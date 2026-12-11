"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Chessboard } from "@/app/components/Chessboard/Chessboard";
import { ChartFrame, Message, Panel, PanelBody, Spinner } from "@/app/components/ui";
import { insightsApi, type HeatmapReport } from "@/app/lib/insightsApi";
import { useAccountStore } from "@/app/store/accountStore";

/**
 * The heatmap is a board, not a list: the tint on each square is the weighted
 * count of your own errors there, from the server's stored analysis. Hovering
 * or focusing a square reads its counts through the table below the board.
 */
export function HeatmapPanel({ refreshToken = 0 }: { refreshToken?: number }) {
	const userId = useAccountStore((s) => s.userId);
	const [report, setReport] = useState<HeatmapReport | null>(null);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		if (!userId) return;
		let active = true;
		insightsApi
			.heatmap(userId)
			.then((payload) => {
				if (!active) return;
				setReport(payload);
				setError(null);
			})
			.catch(() => {
				if (active) setError("The heatmap could not be read.");
			})
		return () => {
			active = false;
		};
	}, [userId, refreshToken]);

	const loading = !report && !error;

	const heat = useMemo(() => {
		if (!report || report.squares.length === 0) return {};
		const max = report.squares[0]?.weight ?? 1;
		const out: Record<string, number> = {};
		for (const row of report.squares) out[row.square] = row.weight / max;
		return out;
	}, [report]);

	const worst = report?.squares.slice(0, 4) ?? [];

	return (
		<Panel>
			<PanelBody>
				<ChartFrame
					title="Blunder squares"
					readout={report ? `${report.moves} moves read` : undefined}
					caption="Tints come from the destination square of your own errors in the newest analysed games. A darker square is a habit, not a single move."
					empty={
						report && report.squares.length === 0
							? "No errors are stored yet. Analyse a game and your mistakes appear here, square by square."
							: undefined
					}
				>
					<div className="grid gap-4 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
				{!userId ? (
					<Message kind="info">
						Sign in to draw the map from your own games.
					</Message>
				) : loading && !report ? (
					<p className="flex items-center gap-2 text-xs text-dim">
						<Spinner size="sm" label="Loading heatmap" />
						Reading your analysed moves…
					</p>
				) : error ? (
					<Message kind="err">{error}</Message>
				) : !report || report.squares.length === 0 ? (
					<p className="text-xs leading-relaxed text-muted">
						No errors are stored yet. Analyse a game and your mistakes
						appear here, square by square.
					</p>
				) : (
					<div className="max-w-[320px]">
						<Chessboard
							position="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
							heat={heat}
							hidePieces
							showCoordinates
							disabled
						/>
					</div>
				)}

				<div className="flex min-w-0 flex-col gap-3">
					{worst.map((row) => (
						<div
							key={row.square}
							className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-seam pb-2 last:border-b-0"
						>
							<span className="font-mono text-sm font-semibold text-ink">
								{row.square}
							</span>
							<span className="text-xs text-muted">
								{row.blunders} blunder{row.blunders === 1 ? "" : "s"},{" "}
								{row.mistakes} mistake{row.mistakes === 1 ? "" : "s"}
							</span>
							{row.sample && (
								<Link
									href={`/analyze?gameId=${encodeURIComponent(row.sample.gameId)}`}
									className="font-mono text-[11px] text-accent hover:underline"
								>
									{row.sample.san}
								</Link>
							)}
						</div>
					))}
					{report?.worst?.sample && (
						<Link
							href={`/analyze?gameId=${encodeURIComponent(report.worst.sample.gameId)}`}
							className="text-xs text-accent hover:underline"
						>
							Open the game behind square {report.worst.square}
						</Link>
					)}
					</div>
					</div>
				</ChartFrame>
			</PanelBody>
		</Panel>
	);
}

export default HeatmapPanel;
