import type { PieceColor, PieceType } from "@/app/core/types";

interface PieceComponentProps {
	type: PieceType;
	color: PieceColor;
	isDragging?: boolean;
	/** A checkmated king is laid on its side (CSS rotation). */
	fallen?: boolean;
	/** Icon-font theme class; selects the font-palette in globals.css. */
	theme?: string;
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
	fallen = false,
	theme = "default-theme",
}: PieceComponentProps) {
	const classNames = [
		"chess-piece",
		COLOR_CLASS[color],
		isDragging && "piece-dragging",
		fallen && "piece-fallen",
	]
		.filter(Boolean)
		.join(" ");

	return (
		<div className={classNames}>
			<span
				aria-hidden="true"
				className={`piece-symbol piece-icon ${PIECE_ICON_CLASS[type]} ${theme}`}
			/>
		</div>
	);
}

export default PieceComponent;
