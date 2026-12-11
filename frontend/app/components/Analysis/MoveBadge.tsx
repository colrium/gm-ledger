"use client";

import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import {
	mdiAlertCircle,
	mdiCheckDecagram,
	mdiCloseCircle,
	mdiStarFourPoints,
} from "@mdi/js";
import { SEVERITY_LABEL, SEVERITY_VAR, type Severity } from "@/app/lib/severity";

/** The four verdicts worth marking on a square, with their icon. */
export const VERDICT_ICONS = {
	BLUNDER: mdiCloseCircle,
	MISTAKE: mdiAlertCircle,
	GREAT: mdiStarFourPoints,
	BRILLIANT: mdiCheckDecagram,
} as const;

export type Verdict = keyof typeof VERDICT_ICONS;

/**
 * A stored classification, or null. Only these four verdicts are drawn: a
 * BEST, EXCELLENT, GOOD, BOOK or INACCURACY move is not worth covering a
 * piece with, and a live evaluation carries no verdict at all.
 */
export function verdictSeverity(
	value: string | null | undefined,
): Verdict | null {
	if (!value) return null;
	return Object.prototype.hasOwnProperty.call(VERDICT_ICONS, value)
		? (value as Verdict)
		: null;
}

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

/**
 * Top-right corner of a square, as a percentage of the board, honouring
 * orientation: the same square sits on the opposite side of a flipped board.
 */
export function badgePosition(
	square: string,
	orientation: "w" | "b" = "w",
): { left: string; top: string } {
	const fileIdx = FILES.indexOf(square[0] as "a");
	const rank = Number(square[1]);
	if (fileIdx < 0 || !Number.isFinite(rank) || rank < 1 || rank > 8) {
		return { left: "0%", top: "0%" };
	}
	const col = orientation === "w" ? fileIdx : 7 - fileIdx;
	const row = orientation === "w" ? 8 - rank : rank - 1;
	return {
		left: `${((col + 1) * 100) / 8}%`,
		top: `${(row * 100) / 8}%`,
	};
}

/**
 * The verdict marker for the move on screen, drawn on its destination square.
 * It reports a stored classification only; nothing here decides a verdict.
 */
export function MoveBadge({
	square,
	severity,
	san,
	orientation = "w",
}: {
	square: string;
	severity: Severity;
	san?: string | null;
	orientation?: "w" | "b";
}) {
	const verdict = verdictSeverity(severity);
	if (!verdict || !square) return null;

	const { left, top } = badgePosition(square, orientation);
	const label = SEVERITY_LABEL[verdict];
	const text = san ? `${label}: ${san}` : label;

	return (
		<span
			className="move-badge"
			role="img"
			aria-label={text}
			title={text}
			style={{ left, top, color: SEVERITY_VAR[verdict] }}
		>
			<Icon path={VERDICT_ICONS[verdict]} size="1em" className="shrink-0" />
		</span>
	);
}

export default MoveBadge;
