"use client";

/**
 * Sparkline: a small line for one series. Values are plotted in order with a
 * dot on the last point, and the label states the first and last reading.
 * Decorative geometry; the accessible name carries the numbers.
 */
export function Sparkline({
	values,
	label,
	height = 44,
	color = "var(--accent)",
	className = "",
}: {
	values: number[];
	label: string;
	height?: number;
	color?: string;
	className?: string;
}) {
	const points = values.filter((value) => Number.isFinite(value));
	if (points.length === 0) {
		return <p className={`text-xs text-dim ${className}`}>{label}: no data</p>;
	}

	const width = 160;
	const min = Math.min(...points);
	const max = Math.max(...points);
	const span = max - min || 1;
	const step = points.length > 1 ? width / (points.length - 1) : 0;
	const coords = points.map((value, index) => {
		const x = points.length > 1 ? index * step : width / 2;
		const y = height - 4 - ((value - min) / span) * (height - 8);
		return { x, y };
	});
	const path = coords
		.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
		.join(" ");
	const last = coords[coords.length - 1];

	return (
		<div className={className}>
			<svg
				viewBox={`0 0 ${width} ${height}`}
				width="100%"
				height={height}
				role="img"
				aria-label={`${label}: ${points[0]} to ${points[points.length - 1]}`}
				preserveAspectRatio="none"
			>
				<path d={path} fill="none" stroke={color} strokeWidth="1.5" />
				<circle cx={last.x} cy={last.y} r="2.5" fill={color} />
			</svg>
			<p className="mt-1 flex justify-between font-mono text-[10px] tabular-nums text-dim">
				<span>{points[0]}</span>
				<span>{points[points.length - 1]}</span>
			</p>
		</div>
	);
}

export default Sparkline;
