"use client";

import React from "react";

export type FigureSize = "m" | "l" | "xl";

const SIZES: Record<FigureSize, string> = {
	m: "text-[32px]",
	l: "text-[56px]",
	xl: "text-[88px]",
};

function Odometer({ text }: { text: string }) {
	return (
		<span aria-hidden="true" className="inline-flex items-baseline">
			{text.split("").map((char, index) =>
				/\d/.test(char) ? (
					<span
						key={index}
						className="inline-block h-[1em] overflow-hidden leading-none"
					>
						<span
							className="flex flex-col transition-transform duration-[600ms] [transition-timing-function:var(--ease-out)]"
							style={{
								transform: `translateY(-${Number(char)}em)`,
							}}
						>
							{Array.from({ length: 10 }, (_, digit) => (
								<span key={digit} className="block h-[1em] leading-none">
									{digit}
								</span>
							))}
						</span>
					</span>
				) : (
					<span key={index}>{char}</span>
				),
			)}
		</span>
	);
}

/**
 * The Figure (DESIGN.md signature move 3): one loud numeral per region with
 * its unit small and dim, a label caption and an optional slot beneath (a
 * sparkline usually). Numbers roll like an odometer once per change; the
 * global reduced motion rule makes the roll instant instead.
 */
export function Figure({
	value,
	unit,
	label,
	caption,
	size = "l",
	format,
	children,
	className = "",
}: {
	value: number;
	unit?: string;
	label?: string;
	caption?: string;
	size?: FigureSize;
	format?: (value: number) => string;
	children?: React.ReactNode;
	className?: string;
}) {
	const text = format ? format(value) : String(value);
	return (
		<div className={className}>
			{label && <p className="panel-label">{label}</p>}
			<p
				className={`mt-1 flex items-baseline gap-2 font-medium tracking-[-0.03em] text-ink tabular-nums ${SIZES[size]}`}
				aria-label={unit ? `${text} ${unit}` : text}
			>
				<Odometer text={text} />
				{unit && (
					<span className="text-[0.4em] font-normal tracking-normal text-dim">
						{unit}
					</span>
				)}
			</p>
			{caption && <p className="mt-1 text-xs text-muted">{caption}</p>}
			{children}
		</div>
	);
}

export default Figure;
