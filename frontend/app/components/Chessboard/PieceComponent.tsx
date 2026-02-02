import React from "react";
import { Piece } from "@/app/core/pieces";

interface PieceComponentProps {
	piece: Piece;
	isDragging?: boolean;
}

export function PieceComponent({
	piece,
	isDragging = false,
}: PieceComponentProps) {
	const classNames = [
		"chess-piece",
		`piece-${piece.color}`,
		`piece-${piece.type}`,
		isDragging && "piece-dragging",
	]
		.filter(Boolean)
		.join(" ");

	return (
		<div className={classNames}>
			<span className="piece-symbol">{piece.symbol}</span>
		</div>
	);
}
