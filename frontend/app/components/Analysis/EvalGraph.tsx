"use client";

import { useMemo } from "react";
import {
	isError,
	SEVERITY_VAR,
	type Severity,
} from "@/app/lib/severity";

export interface EvalPoint {
	ply: number;
	san: string;
	evalPawns: number;
	severity?: Severity;
}

const MAX_PAWNS = 6;

/**
 * Evaluation graph: the game's whole arc at a glance, drawn in the accent, with
 * every mistake and blunder marked at the ply it happened. Clicking a marker
 * jumps to that move — the graph is a control, not an illustration.
 */
export function EvalGraph({
	points,
	currentPly,
	onSelectPly,
	height = 104,
}: {
	points: EvalPoint[];
	currentPly: number;
	onSelectPly?: (ply: number) => void;
	height?: number;
}) {
	const clamped = (v: number) => Math.max(-MAX_PAWNS, Math.min(MAX_PAWNS, v));

	// Percentages: 0% is the bottom of the plot, 100% the top.
	const x = (i: number) =>
		points.length <= 1 ? 50 : (i / (points.length - 1)) * 100;
	const y = (v: number) => 50 - (clamped(v) / MAX_PAWNS) * 46;

	const { linePath, areaPath } = useMemo(() => {
		const line = points
			.map((p, i) => `${i === 0 ? "M" : "L"} ${x(i)} ${y(p.evalPawns)}`)
			.join(" ");
		return {
			linePath: line,
			areaPath: line ? `${line} L 100 50 L 0 50 Z` : "",
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [points]);

	if (points.length === 0) {
		return (
			<div
				className="flex items-center justify-center rounded-[3px] border border-dashed border-seam text-xs text-dim"
				style={{ height }}
			>
				No evaluation data yet
			</div>
		);
	}

	return (
		<div className="flex items-stretch gap-1.5">
			<div className="relative min-w-0 flex-1" style={{ height }}>
				<svg
					viewBox="0 0 100 100"
					preserveAspectRatio="none"
					className="absolute inset-0 h-full w-full"
					role="img"
					aria-label={`Evaluation over ${points.length} plies, ending at ${
						points[points.length - 1].evalPawns.toFixed(1)
					} pawns for white`}
				>
					<path d={areaPath} fill="var(--accent)" opacity="0.1" />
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
						d={linePath}
						fill="none"
						stroke="var(--accent)"
						strokeWidth="1.25"
						vectorEffect="non-scaling-stroke"
						strokeLinejoin="round"
					/>
					<line
						x1={x(currentPly)}
						y1="0"
						x2={x(currentPly)}
						y2="100"
						stroke="var(--text)"
						strokeWidth="1"
						vectorEffect="non-scaling-stroke"
						style={{
							transition: "left var(--step-duration) var(--ease-step)",
						}}
					/>
				</svg>

				{/* Markers are HTML so they stay perfectly round and focusable. */}
				{points.map((p, i) =>
					p.severity && isError(p.severity) ? (
						<button
							key={p.ply}
							type="button"
							onClick={() => onSelectPly?.(i + 1)}
							title={`${Math.floor(p.ply / 2) + 1}${p.ply % 2 === 1 ? "." : "…"} ${p.san} — ${p.severity.toLowerCase()}`}
							aria-label={`Jump to ${p.san}, ${p.severity.toLowerCase()}`}
							className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-canvas transition-transform hover:scale-125"
							style={{
								left: `${x(i)}%`,
								top: `${y(p.evalPawns)}%`,
								background: SEVERITY_VAR[p.severity],
							}}
						/>
					) : null,
				)}
			</div>

			<div
				aria-hidden="true"
				className="flex w-6 shrink-0 flex-col justify-between py-0.5 text-right font-mono text-[9px] text-dim"
			>
				<span>+{MAX_PAWNS}</span>
				<span>0</span>
				<span>−{MAX_PAWNS}</span>
			</div>
		</div>
	);
}

export default EvalGraph;
