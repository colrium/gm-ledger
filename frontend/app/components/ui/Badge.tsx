import React from "react";

type Tone = "neutral" | "accent" | "best" | "good" | "inaccuracy" | "blunder";

const TONES: Record<Tone, string> = {
	neutral: "border-seam text-muted",
	accent: "border-accent-line text-accent",
	best: "border-best/45 text-best",
	good: "border-good/45 text-good",
	inaccuracy: "border-inaccuracy/45 text-inaccuracy",
	blunder: "border-blunder/45 text-blunder",
};

/**
 * Badge: a pill-shaped status chip, never a floating pill for its own sake.
 * `SAMPLE` and severity labels use it; nothing decorative does.
 */
export function Badge({
	tone = "neutral",
	children,
	className = "",
	title,
}: {
	tone?: Tone;
	children: React.ReactNode;
	className?: string;
	title?: string;
}) {
	return (
		<span
			title={title}
			className={`inline-flex h-5 shrink-0 items-center gap-1 rounded-full border px-2 text-[10px] font-semibold tracking-[0.06em] uppercase ${TONES[tone]} ${className}`}
		>
			{children}
		</span>
	);
}

export default Badge;
