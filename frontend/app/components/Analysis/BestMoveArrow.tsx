"use client";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

/** Center of a square in the 0–8 viewBox, honouring board orientation. */
function squareCenter(
	square: string,
	orientation: "w" | "b",
): [number, number] {
	let fileIdx = FILES.indexOf(square[0] as "a");
	let rank = Number(square[1]);
	if (orientation === "b") {
		fileIdx = 7 - fileIdx;
		rank = 9 - rank;
	}
	return [fileIdx + 0.5, 8 - rank + 0.5];
}

const trim = 0.28;
const corner = 0.26;
const round = (n: number) => Math.round(n * 1000) / 1000;

/**
 * SVG path for a best-move arrow, in the board's 0–8 viewBox.
 *
 * A knight move is not a straight line on a board: it is one square across and
 * two up (or the mirror), so drawing it diagonally cuts across squares the
 * piece never visits. Knight arrows therefore take the long leg first and turn
 * with a rounded right angle, like the arrow a player would draw by hand.
 * Every other move is a straight line trimmed short of the destination center
 * so the arrowhead does not sit under the piece.
 */
export function arrowPath(
	from: string,
	to: string,
	orientation: "w" | "b" = "w",
): string {
	const [x1, y1] = squareCenter(from, orientation);
	const [x2, y2] = squareCenter(to, orientation);
	const dx = x2 - x1;
	const dy = y2 - y1;

	const isKnight =
		(Math.abs(dx) === 2 && Math.abs(dy) === 1) ||
		(Math.abs(dx) === 1 && Math.abs(dy) === 2);

	if (!isKnight) {
		const len = Math.hypot(dx, dy) || 1;
		const ex = x2 - (dx / len) * trim;
		const ey = y2 - (dy / len) * trim;
		return `M ${round(x1)} ${round(y1)} L ${round(ex)} ${round(ey)}`;
	}

	// Turn after the two-square leg: that reads as the knight's own path and
	// keeps the short leg clear of the destination piece.
	const elbowX = Math.abs(dx) > Math.abs(dy) ? x2 : x1;
	const elbowY = Math.abs(dx) > Math.abs(dy) ? y1 : y2;

	const legX = x2 - elbowX;
	const legY = y2 - elbowY;
	const legLen = Math.hypot(legX, legY) || 1;
	const ex = x2 - (legX / legLen) * trim;
	const ey = y2 - (legY / legLen) * trim;

	const inLen = Math.hypot(elbowX - x1, elbowY - y1) || 1;
	const startX = elbowX - ((elbowX - x1) / inLen) * corner;
	const startY = elbowY - ((elbowY - y1) / inLen) * corner;
	const endX = elbowX + (legX / legLen) * corner;
	const endY = elbowY + (legY / legLen) * corner;

	return [
		`M ${round(x1)} ${round(y1)}`,
		`L ${round(startX)} ${round(startY)}`,
		`Q ${round(elbowX)} ${round(elbowY)} ${round(endX)} ${round(endY)}`,
		`L ${round(ex)} ${round(ey)}`,
	].join(" ");
}

/**
 * SVG arrow overlay for the engine's best move. Drawn on a 0–8 viewBox aligned
 * with the board grid, in the accent token so it belongs to the same palette
 * as the last-move mark.
 */
export function BestMoveArrow({
	bestMoveUci,
	orientation = "w",
	bestMoveSan,
}: {
	bestMoveUci?: string | null;
	orientation?: "w" | "b";
	bestMoveSan?: string | null;
}) {
	if (!bestMoveUci || bestMoveUci.length < 4) return null;

	const from = bestMoveUci.slice(0, 2);
	const to = bestMoveUci.slice(2, 4);

	return (
		<svg
			viewBox="0 0 8 8"
			className="pointer-events-none absolute inset-0 h-full w-full"
			role="img"
			aria-label={
				bestMoveSan ? `Engine's best move: ${bestMoveSan}` : "Engine's best move"
			}
		>
			<defs>
				<marker
					id="gml-arrow-head"
					markerWidth="3"
					markerHeight="3"
					refX="1.5"
					refY="1.5"
					orient="auto"
				>
					<path d="M0,0 L3,1.5 L0,3 Z" fill="var(--best)" />
				</marker>
			</defs>
			<path
				d={arrowPath(from, to, orientation)}
				fill="none"
				stroke="var(--best)"
				strokeWidth="0.16"
				strokeLinecap="round"
				strokeLinejoin="round"
				opacity="0.92"
				markerEnd="url(#gml-arrow-head)"
			/>
		</svg>
	);
}

export default BestMoveArrow;
