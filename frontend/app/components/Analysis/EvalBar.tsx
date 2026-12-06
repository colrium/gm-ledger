"use client";

import "./EvalBar.css";

/**
 * Evaluation rail: white's share from the top, black's from the bottom, with
 * the number itself set in the seam beside the division. Geometry lives in
 * `EvalBar.css` and reads one custom property, so the same markup serves the
 * vertical rail beside the board and the horizontal strip above it on phones.
 */
export function EvalBar({
	evalPawns,
	mate,
	className = "",
}: {
	evalPawns: number;
	mate?: number;
	className?: string;
}) {
	// Clamp to ±8 pawns for display. White's share runs 0 (black winning by the
	// clamp) to 1 (white winning by the clamp), exposed twice: as a unitless
	// factor the rail scales its layers by, and as a percentage the label rides
	// the division at.
	const clamped = Math.max(-8, Math.min(8, evalPawns));
	const whiteScale = (clamped + 8) / 16;

	const label =
		mate !== undefined
			? `M${Math.abs(mate)}`
			: evalPawns > 0
				? `+${evalPawns.toFixed(1)}`
				: evalPawns.toFixed(1);

	return (
		<div
			className={`eval-bar ${className}`}
			style={
			{
				"--eval-white-scale": whiteScale,
				"--eval-white-share": `${whiteScale * 100}%`,
			} as React.CSSProperties
		}
			role="img"
			aria-label={`Evaluation ${label} ${mate !== undefined ? `mate in ${Math.abs(mate)}` : `pawns for white`}`}
		>
			<div className="eval-bar-share eval-bar-black" />
			<div className="eval-bar-share eval-bar-white" />
			<span className="eval-bar-label" aria-hidden="true">
				{label}
			</span>
		</div>
	);
}

export default EvalBar;
