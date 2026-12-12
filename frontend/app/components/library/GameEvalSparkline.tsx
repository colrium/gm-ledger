"use client";

import { SEVERITY_VAR } from "@/app/lib/severity";

/** Same clamp as the workspace EvalGraph, so a thumbnail and the full graph agree. */
const MAX_PAWNS = 6;

/**
 * One analysed game's evaluation as a table-row thumbnail: the white-centric
 * series from the games page, clamped to the workspace graph's range, with a
 * dashed baseline and a severity tick under every mistake and blunder. It is
 * a thumbnail of `EvalGraph`, not a second chart: no axes, no interaction,
 * and an accessible label that states the final evaluation in words.
 */
export function GameEvalSparkline({
	series,
	classifications,
}: {
	series: number[] | null | undefined;
	classifications?: string[] | null;
}) {
	if (!series || series.length === 0) {
		return <span className="text-xs text-dim">Not available</span>;
	}

	const clamped = (value: number) =>
		Math.max(-MAX_PAWNS, Math.min(MAX_PAWNS, value));
	const x = (index: number) =>
		series.length <= 1 ? 50 : (index / (series.length - 1)) * 100;
	const y = (value: number) => 50 - (clamped(value) / MAX_PAWNS) * 44;

	const line = series
		.map(
			(value, index) =>
				`${index === 0 ? "M" : "L"} ${x(index).toFixed(1)} ${y(value).toFixed(1)}`,
		)
		.join(" ");
	const final = series[series.length - 1];

	return (
		<div
			role="img"
			aria-label={`Evaluation graph over ${series.length} moves, ending at ${final.toFixed(1)} pawns for white${classifications?.some(
				(label) => label === "BLUNDER",
			) ? ", with blunders marked" : ""}`}
			className="h-8 w-36 shrink-0"
		>
			<svg
				viewBox="0 0 100 100"
				preserveAspectRatio="none"
				aria-hidden="true"
				className="h-full w-full"
			>
				<line
					x1="0"
					y1="50"
					x2="100"
					y2="50"
					stroke="var(--seam-strong)"
					strokeWidth="1"
					vectorEffect="non-scaling-stroke"
					strokeDasharray="3 3"
				/>
				<path
					d={line}
					fill="none"
					stroke="var(--accent)"
					strokeWidth="1.25"
					vectorEffect="non-scaling-stroke"
					strokeLinejoin="round"
				/>
				{classifications?.map((label, index) =>
					label === "MISTAKE" || label === "BLUNDER" ? (
						<line
							key={index}
							x1={x(index)}
							y1="88"
							x2={x(index)}
							y2="100"
							stroke={SEVERITY_VAR[label]}
							strokeWidth="2"
							vectorEffect="non-scaling-stroke"
						/>
					) : null,
				)}
			</svg>
		</div>
	);
}

export default GameEvalSparkline;
