/**
 * Gauge: one percentage drawn as an accent arc with the number inside. A data
 * read, not decoration: the arc geometry follows `value`, and the accessible
 * name repeats it.
 */
export function Gauge({
	value,
	label,
	caption,
	size = 112,
	tone = "var(--accent)",
	className = "",
}: {
	/** 0..100 */
	value: number;
	label: string;
	caption?: string;
	size?: number;
	tone?: string;
	className?: string;
}) {
	const clamped = Math.max(0, Math.min(100, value));
	const radius = 42;
	const circumference = 2 * Math.PI * radius;
	const dash = (clamped / 100) * circumference;

	return (
		<figure className={`flex flex-col items-center gap-1 text-center ${className}`}>
			<svg
				viewBox="0 0 100 100"
				width={size}
				height={size}
				role="img"
				aria-label={`${label}: ${Math.round(clamped)} percent`}
			>
				<circle
					cx="50"
					cy="50"
					r={radius}
					fill="none"
					stroke="var(--seam)"
					strokeWidth="7"
				/>
				<circle
					cx="50"
					cy="50"
					r={radius}
					fill="none"
					stroke={tone}
					strokeWidth="7"
					strokeLinecap="round"
					strokeDasharray={`${dash} ${circumference}`}
					transform="rotate(-90 50 50)"
				/>
				<text
					x="50"
					y="54"
					textAnchor="middle"
					className="fill-ink font-mono text-[20px] font-semibold tabular-nums"
				>
					{Math.round(clamped)}%
				</text>
			</svg>
			{/* The svg text is the figure; this caption names the measure. */}
			<figcaption className="text-[11px] text-muted">
				{caption ?? label}
			</figcaption>
		</figure>
	);
}

export default Gauge;
