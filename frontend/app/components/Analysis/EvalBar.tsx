"use client";

import "./EvalBar.css";

/**
 * White-centric eval in pawns (positive = white better).
 *
 * Vertical bar beside the board from `sm` up; on phones it becomes a thin
 * horizontal strip above the board so the board keeps the full width.
 * Geometry lives in `EvalBar.css`, driven by the `--eval-white-share` custom
 * property so the same markup serves both orientations.
 */
export function EvalBar({ evalPawns }: { evalPawns: number }) {
	// Clamp to ±8 pawns for display; map to 0–100% white share.
	const clamped = Math.max(-8, Math.min(8, evalPawns));
	const whiteShare = ((clamped + 8) / 16) * 100;

	const label = evalPawns > 0 ? `+${evalPawns.toFixed(1)}` : evalPawns.toFixed(1);

	return (
		<div
			className="eval-bar"
			style={{ "--eval-white-share": `${whiteShare}%` } as React.CSSProperties}
			role="img"
			aria-label={`Evaluation ${label} pawns for white`}
			title={`Eval: ${label}`}
		>
			{/* Black share — right on mobile, bottom from sm up. */}
			<div className="eval-bar-share eval-bar-black" />
			{/* White share — left on mobile, top from sm up. */}
			<div className="eval-bar-share eval-bar-white" />
			{Math.abs(evalPawns) >= 20 && (
				<div className="eval-bar-mate">M</div>
			)}
		</div>
	);
}

export default EvalBar;
