import React from "react";

/**
 * LedgerRule (DESIGN.md signature move 1): under every page title a 1px
 * seam-strong line, a 3px gap, a 1px seam line. The double form draws left
 * to right on load. Section breaks inside a page use the single form.
 */
export function LedgerRule({
	variant = "double",
	animate = true,
	className = "",
}: {
	variant?: "double" | "single";
	animate?: boolean;
	className?: string;
}) {
	if (variant === "single") {
		return (
			<div
				aria-hidden="true"
				className={`border-t border-seam ${className}`}
			/>
		);
	}
	return (
		<div
			aria-hidden="true"
			className={`${animate ? "ledger-rule-draw" : ""} ${className}`}
		>
			<div className="border-t border-seam-strong" />
			<div className="mt-[3px] border-t border-seam" />
		</div>
	);
}

export default LedgerRule;
