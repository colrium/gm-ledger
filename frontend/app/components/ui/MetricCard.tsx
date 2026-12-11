import React from "react";
import { Figure } from "./Figure";

export type MetricTone =
	| "neutral"
	| "accent"
	| "good"
	| "warn"
	| "danger";

/**
 * MetricCard reshaped onto the Figure pattern (M52). It is kept only as a
 * figure plate for the session, vision and weekly callers until those
 * milestones migrate them to Figure and leader rows directly. The old tone
 * colouring is gone: severity colours report centipawn loss only, so a
 * timer, streak or rating figure never wears them. The tone prop stays in
 * the type for caller compatibility and carries no colour.
 */
export function MetricCard({
	label,
	value,
	unit,
	hint,
	children,
	className = "",
}: {
	label: string;
	value: React.ReactNode;
	unit?: string;
	hint?: React.ReactNode;
	/** Retained for compatibility. No longer colours the figure. */
	tone?: MetricTone;
	children?: React.ReactNode;
	className?: string;
}) {
	return (
		<div
			className={`plate rounded-[var(--radius-panel)] p-5 ${className}`}
		>
			{typeof value === "number" ? (
				<Figure value={value} unit={unit} label={label} size="m" />
			) : (
				<>
					<p className="panel-label">{label}</p>
					<p className="mt-1 flex items-baseline gap-2 text-[32px] leading-none font-medium tracking-[-0.03em] text-ink tabular-nums">
						{value}
						{unit && (
							<span className="text-[0.4em] font-normal text-dim">
								{unit}
							</span>
						)}
					</p>
				</>
			)}
			{hint && <p className="mt-2 text-xs leading-relaxed text-muted">{hint}</p>}
			{children}
		</div>
	);
}

export default MetricCard;
