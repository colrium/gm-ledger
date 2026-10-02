"use client";

/** Lightweight inline SVG line chart for a numeric series. */
export function LineChart({
	series,
	color = "#81b64c",
	height = 120,
}: {
	series: { x: string; y: number | null }[];
	color?: string;
	height?: number;
}) {
	const points = series.filter((p) => p.y !== null) as { x: string; y: number }[];
	if (points.length < 2) {
		return (
			<p className="py-8 text-center text-xs text-neutral-400">
				Not enough data yet — sync games and analyze a few first.
			</p>
		);
	}
	const ys = points.map((p) => p.y);
	const min = Math.min(...ys);
	const max = Math.max(...ys);
	const range = max - min || 1;
	const y = (v: number) => height - 8 - ((v - min) / range) * (height - 16);
	const x = (i: number) => (i / (points.length - 1)) * 100;

	const path = points.map((p, i) => `${i === 0 ? "M" : "L"} ${x(i)} ${y(p.y)}`).join(" ");

	return (
		<svg
			viewBox={`0 0 100 ${height}`}
			preserveAspectRatio="none"
			className="w-full"
			role="img"
			aria-label="Trend chart"
		>
			<path
				d={path}
				fill="none"
				stroke={color}
				strokeWidth="1.5"
				vectorEffect="non-scaling-stroke"
			/>
			<circle cx={x(points.length - 1)} cy={y(points[points.length - 1].y)} r="2" fill={color} />
		</svg>
	);
}

export default LineChart;
