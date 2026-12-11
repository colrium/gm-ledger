import React from "react";

export type Severity =
	| "best"
	| "excellent"
	| "good"
	| "great"
	| "brilliant"
	| "inaccuracy"
	| "mistake"
	| "blunder";

/** Severity bar or tick. Severity colours report centipawn loss only. */
export function SeverityTick({
	severity,
	className = "",
}: {
	severity: Severity;
	className?: string;
}) {
	return (
		<span
			aria-hidden="true"
			className={`inline-block w-[2px] shrink-0 self-stretch ${className}`}
			style={{ background: `var(--${severity})` }}
		/>
	);
}

export interface SeveritySpineEntry {
	key: string;
	severity: Severity;
	content: React.ReactNode;
}

/**
 * SeveritySpine (DESIGN.md signature move 7): a 1px vertical spine down the
 * left of a chronological list with a severity tick per entry.
 */
export function SeveritySpine({
	entries,
	className = "",
}: {
	entries: SeveritySpineEntry[];
	className?: string;
}) {
	return (
		<ol className={`relative ${className}`}>
			<span
				aria-hidden="true"
				className="absolute top-0 bottom-0 left-[5px] w-px bg-seam"
			/>
			{entries.map((entry) => (
				<li key={entry.key} className="relative flex gap-3 py-1.5">
					<span className="relative z-10 flex w-3 shrink-0 justify-center">
						<span
							aria-hidden="true"
							className="mt-1 block h-2.5 w-2.5 rounded-[var(--radius-tight)] border border-canvas"
							style={{ background: `var(--${entry.severity})` }}
						/>
					</span>
					<div className="min-w-0 flex-1">{entry.content}</div>
				</li>
			))}
		</ol>
	);
}

export default SeveritySpine;
