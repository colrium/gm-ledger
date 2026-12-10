import React from "react";

export type MetricTone =
	| "neutral"
	| "accent"
	| "good"
	| "warn"
	| "danger";

const TONES: Record<MetricTone, string> = {
	neutral: "text-ink",
	accent: "text-accent",
	good: "text-best",
	warn: "text-inaccuracy",
	danger: "text-blunder",
};

/**
 * Metric card: one measured figure, its label and an optional note. The
 * number is tabular and set large; nothing decorative sits beside it.
 */
export function MetricCard({
	label,
	value,
	unit,
	hint,
	tone = "neutral",
	children,
	className = "",
}: {
	label: string;
	value: React.ReactNode;
	unit?: string;
	hint?: React.ReactNode;
	tone?: MetricTone;
	children?: React.ReactNode;
	className?: string;
}) {
	return (
		<div
			className={`rounded-[var(--radius-card)] border border-seam bg-panel p-4 ${className}`}
		>
			<p className="panel-label">{label}</p>
			<p
				className={`mt-2 flex items-baseline gap-1.5 font-mono text-2xl font-semibold tracking-tight tabular-nums ${TONES[tone]}`}
			>
				{value}
				{unit && <span className="text-sm font-normal text-dim">{unit}</span>}
			</p>
			{hint && <p className="mt-1 text-xs leading-relaxed text-muted">{hint}</p>}
			{children}
		</div>
	);
}

export default MetricCard;
