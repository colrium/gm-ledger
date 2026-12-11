import React from "react";

/**
 * BoardMount: the mounted plate for boards that are not the shared
 * Chessboard (bare drill boards, the heatmap board). The shared Chessboard
 * renders the same flat plate itself in its mounted mode. 14px surface
 * radius, hairline seam-strong edge, no shadow, 20px of mat.
 */
export function BoardMount({
	children,
	className = "",
}: {
	children: React.ReactNode;
	className?: string;
}) {
	return (
		<section
			data-testid="board-mount-plate"
			className={`plate rounded-[var(--radius-surface)] border-seam-strong p-5 ${className}`}
		>
			{children}
		</section>
	);
}

export default BoardMount;
