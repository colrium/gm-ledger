import React from "react";
import { Move } from "@/app/core/types";

interface MoveHistoryProps {
	moves: Move[];
}

export function MoveHistory({ moves }: MoveHistoryProps) {
	const formatMove = (move: Move, index: number): string => {
		const moveNumber = Math.floor(index / 2) + 1;
		const isWhiteMove = index % 2 === 0;
		const prefix = isWhiteMove ? `${moveNumber}.` : "";

		let notation = `${move.piece.symbol} ${move.to.notation}`;
		if (move.capturedPiece) {
			notation = `${move.piece.symbol} x ${move.to.notation}`;
		}

		return `${prefix} ${notation}`;
	};

	return (
		<div className="move-history">
			<h3>Move History</h3>
			<div className="moves-list">
				{moves.length === 0 ? (
					<div className="no-moves">No moves yet</div>
				) : (
					moves.map((move, index) => (
						<div key={index} className="move-item">
							<span className="move-number">{index + 1}.</span>
							<span className="move-notation">
								{formatMove(move, index)}
							</span>
						</div>
					))
				)}
			</div>
		</div>
	);
}
