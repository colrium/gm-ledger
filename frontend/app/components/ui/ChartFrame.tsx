import React from "react";

/**
 * ChartFrame (DESIGN.md, Progress composition): the one frame every chart
 * uses. Header holds title, unit, the range control slot and the mono
 * readout strip for the hovered point. Lines label themselves at their right
 * end inside the plot. A chart with no data renders its axes and the honest
 * message, never a blank plate.
 */
export function ChartFrame({
	title,
	unit,
	readout,
	controls,
	caption,
	empty,
	children,
	className = "",
}: {
	title: string;
	unit?: string;
	/** Fixed mono readout for the hovered point, DESIGN.md move 10. */
	readout?: string;
	controls?: React.ReactNode;
	caption?: string;
	/** When set, the axes and this message render instead of the plot. */
	empty?: string;
	children?: React.ReactNode;
	className?: string;
}) {
	return (
		<section className={className} aria-label={title}>
			<div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
				<p className="text-base font-semibold tracking-[-0.01em] text-ink">
					{title}
					{unit && (
						<span className="ml-2 text-xs font-normal text-dim">{unit}</span>
					)}
				</p>
				{controls}
			</div>
			{readout && (
				<p className="mt-1 font-mono text-xs text-dim tabular-nums" aria-live="polite">
					{readout}
				</p>
			)}
			{empty ? (
				<div className="mt-3 flex h-40 flex-col justify-end border-b border-l border-seam px-3 pb-2">
					<p className="text-sm text-dim">{empty}</p>
				</div>
			) : (
				<div className="mt-3">{children}</div>
			)}
			{caption && <p className="mt-2 text-xs text-muted">{caption}</p>}
		</section>
	);
}

export default ChartFrame;
