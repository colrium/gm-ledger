"use client";

/** White-centric eval in pawns (positive = white better). */
export function EvalBar({ evalPawns }: { evalPawns: number }) {
	// Clamp to ±8 pawns for display; map to 0–100% white share.
	const clamped = Math.max(-8, Math.min(8, evalPawns));
	const whiteShare = ((clamped + 8) / 16) * 100;

	const label = evalPawns > 0 ? `+${evalPawns.toFixed(1)}` : evalPawns.toFixed(1);

	return (
		<div
			className="relative h-full w-6 shrink-0 overflow-hidden rounded border border-neutral-300 dark:border-neutral-600"
			role="img"
			aria-label={`Evaluation ${label} pawns for white`}
			title={`Eval: ${label}`}
		>
			{/* Black share (bottom) */}
			<div className="absolute inset-x-0 bottom-0 bg-neutral-800 dark:bg-black" style={{ height: `${whiteShare}%` }} />
			{/* White share (top) */}
			<div className="absolute inset-x-0 top-0 bg-neutral-100 dark:bg-neutral-200" style={{ height: `${100 - whiteShare}%` }} />
			{/* Mate indicator */}
			{Math.abs(evalPawns) >= 20 && (
				<div className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-red-600">
					M
				</div>
			)}
		</div>
	);
}

export default EvalBar;
