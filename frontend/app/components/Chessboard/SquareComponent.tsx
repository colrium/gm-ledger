import React from "react";
import { Square, Piece } from "@/app/core";
import { PieceComponent } from "./PieceComponent";

interface SquareComponentProps {
	square: Square;
	piece: Piece | null;
	isSelected: boolean;
	isLegalMove: boolean;
	isHighlighted: boolean;
	isLastMove: boolean;
	onClick: () => void;
	showCoordinates: boolean;
}

export function SquareComponent({
	square,
	piece,
	isSelected,
	isLegalMove,
	isHighlighted,
	isLastMove,
	onClick,
	showCoordinates,
}: SquareComponentProps) {
	const classNames = [
		"chessboard-square",
		`square-${square.color}`,
		isSelected && "square-selected",
		isLegalMove && "square-legal-move",
		isHighlighted && "square-highlighted",
		isLastMove && "square-last-move",
	]
		.filter(Boolean)
		.join(" ");

	const showFileLabel = square.rank === 1;
	const showRankLabel = square.file === "a";

	return (
		<div
			className={classNames}
			onClick={onClick}
			data-square={square.notation}
		>
			{/* Legal move indicator */}
			{isLegalMove && !piece && <div className="legal-move-dot" />}

			{/* Capture indicator */}
			{isLegalMove && piece && <div className="legal-move-capture" />}

			{/* Piece */}
			{piece && <PieceComponent piece={piece} />}

			{/* Coordinates */}
			{showCoordinates && (
				<>
					{showFileLabel && (
						<div className="square-file-label">{square.file}</div>
					)}
					{showRankLabel && (
						<div className="square-rank-label">{square.rank}</div>
					)}
				</>
			)}
		</div>
	);
}
