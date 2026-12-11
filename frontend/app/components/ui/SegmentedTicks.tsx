import React from "react";

/** Segmented tick progress: filled ticks over a dim track, value in text. */
export function SegmentedTicks({
	value,
	max,
	label,
	className = "",
}: {
	value: number;
	max: number;
	label?: string;
	className?: string;
}) {
	const clamped = Math.max(0, Math.min(max, Math.round(value)));
	return (
		<div className={className}>
			<div
				role="img"
				aria-label={label ?? `${clamped} of ${max}`}
				className="flex gap-[3px]"
			>
				{Array.from({ length: max }, (_, index) => (
					<span
						key={index}
						aria-hidden="true"
						className={`h-2 flex-1 rounded-[var(--radius-tight)] ${
							index < clamped
								? "bg-accent"
								: "border border-seam bg-seam/40"
						}`}
					/>
				))}
			</div>
			<span className="sr-only">
				{label ?? `${clamped} of ${max}`}
			</span>
		</div>
	);
}

export default SegmentedTicks;
