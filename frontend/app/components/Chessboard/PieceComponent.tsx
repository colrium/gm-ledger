import type { PieceColor, PieceType } from "@/app/core/types";

interface PieceComponentProps {
	type: PieceType;
	color: PieceColor;
	isDragging?: boolean;
}

/**
 * Renders a chess piece with the GLM piece icon font (see globals.css).
 * Mapping note: chess.js piece codes map directly onto the icon classes,
 * except knight which uses its historical "n" code.
 */
const PIECE_ICON_CLASS: Record<PieceType, string> = {
	p: "icon-pawn",
	n: "icon-knight",
	b: "icon-bishop",
	r: "icon-rook",
	q: "icon-queen",
	k: "icon-king",
};

const COLOR_CLASS: Record<PieceColor, string> = {
	w: "piece-white",
	b: "piece-black",
};

export function PieceComponent({
	type,
	color,
	isDragging = false,
}: PieceComponentProps) {
	const classNames = [
		"chess-piece",
		COLOR_CLASS[color],
		isDragging && "piece-dragging",
	]
		.filter(Boolean)
		.join(" ");

	return (
		<div className={classNames}>
			<span
				aria-hidden="true"
				className={`piece-symbol piece-icon ${PIECE_ICON_CLASS[type]}`}
			/>
		</div>
	);
}

export default PieceComponent;
