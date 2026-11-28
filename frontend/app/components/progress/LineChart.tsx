"use client";

export interface TrendPoint {
	x: string;
	y: number | null;
}

/**
 * Trend chart for one numeric series over time. Drawn on a strict plot area with
 * a baseline, three reference rules and end labels, so a reader can judge slope
 * and level without a tooltip. The last value is called out because that is the
 * number the player came for.
 */
export function LineChart({
	series,
	tone = "accent",
	height = 132,
	unit = "",
	precision = 0,
}: {
	series: TrendPoint[];
	tone?: "accent" | "best";
	height?: number;
	unit?: string;
	precision?: number;
}) {
	const points = series.filter((p) => p.y !== null) as { x: string; y: number }[];

	if (points.length < 2) {
		return (
			<p className="py-10 text-center text-xs text-dim">
				Not enough data yet — sync games and analyze a few first.
			</p>
		);
	}

	const ys = points.map((p) => p.y);
	const rawMin = Math.min(...ys);
	const rawMax = Math.max(...ys);
	const pad = (rawMax - rawMin) * 0.25 || 1;
	const min = rawMin - pad;
	const max = rawMax + pad;
	const range = max - min;

	const stroke = tone === "best" ? "var(--best)" : "var(--accent)";

	const x = (i: number) => (i / (points.length - 1)) * 100;
	const y = (v: number) => 100 - ((v - min) / range) * 100;

	const line = points.map((p, i) => `${i === 0 ? "M" : "L"} ${x(i)} ${y(p.y)}`).join(" ");
	const area = `${line} L 100 100 L 0 100 Z`;

	const first = points[0];
	const last = points[points.length - 1];
	const delta = last.y - first.y;
	const fmt = (v: number) => v.toFixed(precision);

	return (
		<div>
			<div className="mb-2 flex items-baseline justify-between gap-3">
				<p className="font-mono text-lg font-semibold text-ink">
					{fmt(last.y)}
					{unit}
				</p>
				<p className="font-mono text-xs">
					<span
						style={{ color: delta >= 0 ? "var(--best)" : "var(--blunder)" }}
					>
						{delta >= 0 ? "+" : ""}
						{fmt(delta)}
						{unit}
					</span>
					<span className="ml-1.5 text-dim">
						over {points.length} snapshots
					</span>
				</p>
			</div>

			<div className="relative w-full" style={{ height }}>
				<svg
					viewBox="0 0 100 100"
					preserveAspectRatio="none"
					className="absolute inset-0 h-full w-full"
					role="img"
					aria-label={`Trend from ${fmt(first.y)}${unit} to ${fmt(last.y)}${unit} across ${points.length} snapshots`}
				>
					{[0, 25, 50, 75, 100].map((tick) => (
						<line
							key={tick}
							x1="0"
							y1={tick}
							x2="100"
							y2={tick}
							stroke="var(--seam)"
							strokeWidth="1"
							vectorEffect="non-scaling-stroke"
						/>
					))}
					<path d={area} fill={stroke} opacity="0.08" />
					<path
						d={line}
						fill="none"
						stroke={stroke}
						strokeWidth="1.5"
						strokeLinejoin="round"
						vectorEffect="non-scaling-stroke"
					/>
				</svg>
				<span
					aria-hidden="true"
					className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-canvas"
					style={{ left: "100%", top: `${y(last.y)}%`, background: stroke }}
				/>
			</div>

			<div className="mt-1.5 flex justify-between text-[10px] text-dim">
				<time dateTime={first.x}>
					{new Date(first.x).toLocaleDateString(undefined, {
						month: "short",
						day: "numeric",
					})}
				</time>
				<span className="font-mono">
					{fmt(min)}–{fmt(max)}
					{unit}
				</span>
				<time dateTime={last.x}>
					{new Date(last.x).toLocaleDateString(undefined, {
						month: "short",
						day: "numeric",
					})}
				</time>
			</div>
		</div>
	);
}

export default LineChart;
