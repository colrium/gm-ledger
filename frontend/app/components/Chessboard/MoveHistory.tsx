"use client";

import { useEffect, useRef } from "react";
import { useChessGame } from "@/app/core/ChessGameContext";
import { Panel, PanelBody, PanelHeader } from "@/app/components/ui";

/** Move list for the live board: a ruled scoresheet of SAN pairs, current move on accent ground. */
export function MoveHistory({ onMoveClick }: { onMoveClick?: (ply: number) => void }) {
	const { history } = useChessGame();
	const lastRef = useRef<HTMLDivElement>(null);
	const currentPly = history.length;

	const rows: { number: number; white?: string; black?: string }[] = [];
	history.forEach((move, index) => {
		const moveNumber = Math.floor(index / 2) + 1;
		if (index % 2 === 0) {
			rows.push({ number: moveNumber, white: move.san });
		} else if (rows.length > 0) {
			rows[rows.length - 1].black = move.san;
		}
	});

	useEffect(() => {
		lastRef.current?.scrollIntoView({ block: "nearest" });
	}, [history.length]);

	return (
		<Panel>
			<PanelHeader>Moves</PanelHeader>
			<PanelBody>
				{rows.length === 0 ? (
					<p className="py-4 text-center text-xs text-dim">
						No moves yet: click a piece to begin.
					</p>
				) : (
					<div className="grid grid-cols-[1.75rem_1fr_1fr] gap-x-0.5" ref={lastRef}>
						{rows.map((row, i) => {
							const isLast = i === rows.length - 1;
							const cell = (san: string | undefined, ply: number) =>
								san ? (
									<button
										type="button"
										onClick={() => onMoveClick?.(ply)}
										className={`h-7 rounded-[var(--radius-tight)] px-1.5 text-left font-mono text-xs transition-colors duration-[var(--duration-fast)] ${
											ply + 1 === currentPly
												? "bg-accent font-medium text-accent-ink"
												: "text-muted hover:bg-raised hover:text-ink"
										}`}
									>
										{san}
									</button>
								) : (
									<span className="h-7" />
								);
							return (
								<div key={row.number} className="col-span-3 grid grid-cols-subgrid border-b border-seam last:border-b-0">
									<span className="pl-1.5 font-mono text-[11px] text-muted">
										{row.number}.
									</span>
									{cell(
										row.white,
										(row.number - 1) * 2,
									)}
									<span
										className={
											isLast && !row.black ? "font-semibold text-ink" : undefined
										}
									>
										{cell(row.black, (row.number - 1) * 2 + 1)}
									</span>
								</div>
							);
						})}
					</div>
				)}
			</PanelBody>
		</Panel>
	);
}

export default MoveHistory;
