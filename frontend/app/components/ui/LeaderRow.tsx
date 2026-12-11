import React from "react";

/**
 * LeaderRow (DESIGN.md signature move 2): label and value joined by a dotted
 * leader, value right aligned in tabular type. This is the ledger voice for
 * stat lists, goals and settings summaries.
 */
export function LeaderRow({
	label,
	value,
	hint,
	className = "",
}: {
	label: string;
	value: React.ReactNode;
	hint?: string;
	className?: string;
}) {
	return (
		<div className={className}>
			<div className="flex items-baseline gap-3">
				<span className="text-sm text-muted">{label}</span>
				<span
					aria-hidden="true"
					className="mx-1 flex-1 border-b border-dotted border-seam-strong"
				/>
				<span className="text-right font-mono text-[13px] text-ink tabular-nums">
					{value}
				</span>
			</div>
			{hint && <p className="mt-0.5 text-xs text-dim">{hint}</p>}
		</div>
	);
}

/** SectionLabel: tracked caps standing alone at the top of a region. */
export function SectionLabel({
	children,
	className = "",
}: {
	children: React.ReactNode;
	className?: string;
}) {
	return <p className={`panel-label ${className}`}>{children}</p>;
}

export default LeaderRow;
