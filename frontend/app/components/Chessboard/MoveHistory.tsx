"use client";

import { useChessGame } from "@/app/core/ChessGameContext";

interface MoveHistoryProps {
	/** Optional click handler for jumping to a move (future navigation). */
	onMoveClick?: (ply: number) => void;
}

export function MoveHistory({ onMoveClick }: MoveHistoryProps) {
	const { history } = useChessGame();

	const rows: { number: number; white?: string; black?: string }[] = [];
	history.forEach((move, index) => {
		const moveNumber = Math.floor(index / 2) + 1;
		const isWhite = index % 2 === 0;
		if (isWhite) {
			rows.push({ number: moveNumber, white: move.san });
		} else if (rows.length > 0) {
			rows[rows.length - 1].black = move.san;
		}
	});

	return (
		<div className="move-history">
			<h3>Move History</h3>
			<div className="moves-list">
				{rows.length === 0 ? (
					<div className="no-moves">No moves yet</div>
				) : (
					rows.map((row) => (
						<div key={row.number} className="move-item">
							<span className="move-number">{row.number}.</span>
							<span
								className="move-notation"
								onClick={() => onMoveClick?.((row.number - 1) * 2)}
							>
								{row.white ?? ""}
							</span>
							<span
								className="move-notation"
								onClick={() => onMoveClick?.((row.number - 1) * 2 + 1)}
							>
								{row.black ?? ""}
							</span>
						</div>
					))
				)}
			</div>
		</div>
	);
}

export default MoveHistory;
