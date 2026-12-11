import React from "react";

/**
 * Tooltip: a float plate shown on hover and on focus. The trigger stays
 * keyboard reachable, so the text is never hover only.
 */
export function Tooltip({
	label,
	children,
	className = "",
}: {
	label: string;
	children: React.ReactNode;
	className?: string;
}) {
	return (
		<span className={`group relative inline-flex ${className}`}>
			<span tabIndex={0} className="inline-flex">
				{children}
			</span>
			<span
				role="tooltip"
				className="pointer-events-none absolute bottom-full left-1/2 z-40 mb-2 -translate-x-1/2 rounded-[var(--radius-control)] border border-seam-strong bg-raised px-2 py-1 text-xs whitespace-nowrap text-ink opacity-0 shadow-[var(--lift-2)] transition-opacity duration-[var(--duration-fast)] group-hover:opacity-100 group-focus-within:opacity-100"
			>
				{label}
			</span>
		</span>
	);
}

export default Tooltip;
