import React from "react";

export type GameOutcome = "win" | "draw" | "loss";

/**
 * ResultMark (DESIGN.md signature move 8): small square notation, never a
 * coloured chip. Win is a filled ink square, draw a half fill, loss an
 * outline. No red or green anywhere near a result.
 */
export function ResultMark({
	result,
	className = "",
}: {
	result: GameOutcome | string;
	className?: string;
}) {
	const normalized = result.toLowerCase();
	const label =
		normalized === "win"
			? "Win"
			: normalized === "draw"
				? "Draw"
				: normalized === "loss"
					? "Loss"
					: result;
	const style: React.CSSProperties =
		normalized === "draw"
			? {
					background:
						"linear-gradient(90deg, var(--ink) 50%, transparent 50%)",
				}
			: normalized === "win"
				? { background: "var(--ink)" }
				: {};
	return (
		<span
			role="img"
			aria-label={label}
			title={label}
			style={style}
			className={`inline-block h-2.5 w-2.5 shrink-0 rounded-[var(--radius-tight)] border border-ink ${className}`}
		/>
	);
}

export default ResultMark;
