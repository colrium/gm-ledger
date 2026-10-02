"use client";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

/**
 * SVG arrow overlay for the engine's best move.
 * Rendered absolutely on top of the board; coordinates map algebraic squares
 * to a 0–8 viewBox aligned with the board grid (white orientation).
 */
export function BestMoveArrow({
	bestMoveUci,
	orientation = "w",
}: {
	bestMoveUci?: string | null;
	orientation?: "w" | "b";
}) {
	if (!bestMoveUci || bestMoveUci.length < 4) return null;

	const from = bestMoveUci.slice(0, 2);
	const to = bestMoveUci.slice(2, 4);

	const coords = (square: string): [number, number] => {
		let fileIdx = FILES.indexOf(square[0] as "a");
		let rank = Number(square[1]);
		if (orientation === "b") {
			fileIdx = 7 - fileIdx;
			rank = 9 - rank;
		}
		// Center of the square in an 8x8 grid (offset 0.5).
		return [fileIdx + 0.5, 8 - rank + 0.5];
	};

	const [x1, y1] = coords(from);
	const [x2, y2] = coords(to);

	// Shorten the arrow so it doesn't cover the destination piece center.
	const dx = x2 - x1;
	const dy = y2 - y1;
	const len = Math.hypot(dx, dy) || 1;
	const trim = 0.28;
	const ex = x2 - (dx / len) * trim;
	const ey = y2 - (dy / len) * trim;

	return (
		<svg
			viewBox="0 0 8 8"
			className="pointer-events-none absolute inset-0 h-full w-full"
			aria-hidden="true"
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
					<path d="M0,0 L3,1.5 L0,3 Z" fill="rgba(20,120,60,0.85)" />
				</marker>
			</defs>
			<line
				x1={x1}
				y1={y1}
				x2={ex}
				y2={ey}
				stroke="rgba(20,120,60,0.85)"
				strokeWidth="0.16"
				strokeLinecap="round"
				markerEnd="url(#gml-arrow-head)"
			/>
		</svg>
	);
}

export default BestMoveArrow;
