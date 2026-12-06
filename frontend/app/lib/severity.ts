/**
 * One severity vocabulary for the whole product. The eval rail, the move
 * list, the graphs, the cards and the badges all read these names and these
 * colours, so a "blunder" looks identical everywhere it appears.
 */

export type Severity =
	| "BEST"
	| "EXCELLENT"
	| "GOOD"
	| "GREAT"
	| "BRILLIANT"
	| "INACCURACY"
	| "MISTAKE"
	| "BLUNDER";

export const SEVERITY_LABEL: Record<Severity, string> = {
	BEST: "Best",
	EXCELLENT: "Excellent",
	GOOD: "Good",
	GREAT: "Great",
	BRILLIANT: "Brilliant",
	INACCURACY: "Inaccuracy",
	MISTAKE: "Mistake",
	BLUNDER: "Blunder",
};

/** Token name behind each severity, for use inside `style` and CSS. */
export const SEVERITY_VAR: Record<Severity, string> = {
	BEST: "var(--best)",
	EXCELLENT: "var(--excellent)",
	GOOD: "var(--good)",
	GREAT: "var(--great)",
	BRILLIANT: "var(--brilliant)",
	INACCURACY: "var(--inaccuracy)",
	MISTAKE: "var(--mistake)",
	BLUNDER: "var(--blunder)",
};

/** Tailwind class for a severity text colour (compiled at build time). */
export const SEVERITY_TEXT_CLASS: Record<Severity, string> = {
	BEST: "text-best",
	EXCELLENT: "text-excellent",
	GOOD: "text-good",
	GREAT: "text-great",
	BRILLIANT: "text-brilliant",
	INACCURACY: "text-inaccuracy",
	MISTAKE: "text-mistake",
	BLUNDER: "text-blunder",
};

/**
 * A pattern's impact is not a centipawn loss, so it borrows the ramp rather
 * than being classified by it: but it borrows it in exactly one place, so the
 * same pattern reads the same on the workspace and on Progress. `--muted` is
 * deliberately absent: grey is not on the severity ramp and must not stand in
 * for "this is not costing you anything".
 */
export type PatternImpact = "high" | "medium" | "low";

export const PATTERN_IMPACT: Record<
	PatternImpact,
	{ label: string; severity: Severity }
> = {
	high: { label: "High impact", severity: "BLUNDER" },
	medium: { label: "Medium impact", severity: "INACCURACY" },
	low: { label: "Low impact", severity: "BEST" },
};

const THRESHOLDS: { limit: number; severity: Severity }[] = [
	{ limit: 10, severity: "BEST" },
	{ limit: 25, severity: "EXCELLENT" },
	{ limit: 50, severity: "GOOD" },
	{ limit: 100, severity: "INACCURACY" },
	{ limit: 250, severity: "MISTAKE" },
];

/** Centipawn loss → severity. Shared by the workspace and the graphs. */
export function classifyLoss(lossCentipawns: number): Severity {
	for (const { limit, severity } of THRESHOLDS) {
		if (lossCentipawns < limit) return severity;
	}
	return "BLUNDER";
}

/** Move classes that get a marker on the eval graph. */
export const isError = (severity: Severity) =>
	severity === "BLUNDER" || severity === "MISTAKE";
