"use client";

export interface EvalPoint {
	ply: number;
	san: string;
	evalPawns: number;
	classification?: string;
}

const BLUNDER_CLASSES = new Set(["BLUNDER", "MISTAKE"]);

/**
 * SVG eval graph: white-centric eval per ply with blunder/mistake markers.
 * Clicking a marker jumps to that ply.
 */
export function EvalGraph({
	points,
	currentPly,
	onSelectPly,
	height = 96,
}: {
	points: EvalPoint[];
	currentPly: number;
	onSelectPly?: (ply: number) => void;
	height?: number;
}) {
	if (points.length === 0) {
		return (
			<div className="flex h-24 items-center justify-center text-xs text-neutral-400">
				No evaluation data yet
			</div>
		);
	}

	const width = 100; // viewBox units; scales to container
	const clamped = (v: number) => Math.max(-8, Math.min(8, v));
	const y = (v: number) => height / 2 - (clamped(v) / 8) * (height / 2 - 4);
	const x = (ply: number) =>
		points.length === 1 ? width / 2 : (ply / (points.length - 1)) * width;

	const path = points
		.map((p, i) => `${i === 0 ? "M" : "L"} ${x(i)} ${y(p.evalPawns)}`)
		.join(" ");

	const zero = y(0);

	return (
		<svg
			viewBox={`0 0 ${width} ${height}`}
			preserveAspectRatio="none"
			className="h-24 w-full"
			role="img"
			aria-label="Evaluation graph"
		>
			{/* White advantage fill above the line */}
			<path d={`${path} L ${width} ${zero} L 0 ${zero} Z`} fill="rgba(129,182,76,0.25)" stroke="none" />
			<line x1="0" y1={zero} x2={width} y2={zero} stroke="currentColor" strokeDasharray="2 2" className="text-neutral-300 dark:text-neutral-600" strokeWidth="0.5" />
			<path d={path} fill="none" stroke="#81b64c" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />

			{/* Current ply cursor */}
			{currentPly >= 0 && currentPly < points.length && (
				<line x1={x(currentPly)} y1="0" x2={x(currentPly)} y2={height} stroke="#f6f669" strokeWidth="1" vectorEffect="non-scaling-stroke" />
			)}

			{/* Blunder / mistake markers */}
			{points.map((p, i) =>
				p.classification && BLUNDER_CLASSES.has(p.classification) ? (
					<circle
						key={p.ply}
						cx={x(i)}
						cy={y(p.evalPawns)}
						r="2.5"
						fill={p.classification === "BLUNDER" ? "#e74c3c" : "#f39c12"}
						className="cursor-pointer"
						onClick={() => onSelectPly?.(i + 1)}
					>
						<title>{`${p.san} (${p.classification.toLowerCase()})`}</title>
					</circle>
				) : null,
			)}
		</svg>
	);
}

export default EvalGraph;
