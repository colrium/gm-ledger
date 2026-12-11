import React from "react";

/**
 * StackedQueue (DESIGN.md signature move 9): due review cards as a stack.
 * Up to two lower plates peek 6px and 12px beneath the current card with
 * decreasing opacity. Peeks are decoration only and carry no focus.
 */
export function StackedQueue({
	children,
	peek = [],
	className = "",
}: {
	children: React.ReactNode;
	peek?: React.ReactNode[];
	className?: string;
}) {
	const offsets = [6, 12];
	return (
		<div className={`relative ${className}`}>
			{peek.slice(0, 2).map((card, index) => (
				<div
					key={index}
					aria-hidden="true"
					className="plate pointer-events-none absolute inset-0 rounded-[var(--radius-panel)]"
					style={{
						transform: `translateY(${offsets[index]}px)`,
						opacity: index === 0 ? 0.7 : 0.45,
					}}
				>
					{card}
				</div>
			))}
			<div className="relative">{children}</div>
		</div>
	);
}

export default StackedQueue;
