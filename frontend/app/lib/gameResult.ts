import type { GameResult } from "./api";

const RESULT_LABELS: Record<GameResult, string> = {
	WIN: "Win",
	LOSS: "Loss",
	DRAW: "Draw",
	ABANDONED: "Abandoned",
	TIMEOUT: "Lost on time",
	FORFEIT: "Forfeit",
	UNKNOWN: "Unknown",
};

/**
 * Termination codes arrive from three vocabularies: chess.com (`checkmated`,
 * `timeout`, `resigned`), Lichess (`Time forfeit`, `Normal`) and games played
 * in GML (`checkmate`, `resignation`). They are stored verbatim, so label them
 * here rather than rewriting history in the database.
 */
const END_REASON_LABELS: Record<string, string> = {
	checkmated: "Checkmate",
	checkmate: "Checkmate",
	timeout: "Timeout",
	"time forfeit": "Timeout",
	resigned: "Resignation",
	resignation: "Resignation",
	agreed: "Draw agreed",
	agreement: "Draw agreed",
	draw: "Draw agreed",
	repetition: "Threefold repetition",
	"threefold repetition": "Threefold repetition",
	stalemate: "Stalemate",
	insufficient: "Insufficient material",
	"insufficient material": "Insufficient material",
	"50move": "50-move rule",
	"50 move": "50-move rule",
	"fifty move rule": "50-move rule",
	timevsinsufficient: "Timeout vs insufficient material",
	abandoned: "Abandoned",
	"rules infraction": "Rules infraction",
	normal: "Normal",
	unknown: "Unknown",
};

function normalize(value: string): string {
	return value.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
}

/** `null` when the archive does not know the result. */
export function resultLabel(result: GameResult | null | undefined): string | null {
	if (!result) return null;
	return RESULT_LABELS[result] ?? "Unknown";
}

/** `null` when no termination reason was stored. */
export function endReasonLabel(reason: string | null | undefined): string | null {
	const raw = reason?.trim();
	if (!raw) return null;
	const label = END_REASON_LABELS[normalize(raw)];
	if (label) return label;
	// Unknown vocabulary: show the platform's own words, capitalised.
	return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function resultToneClass(
	result: GameResult | null | undefined,
): string {
	if (result === "WIN") return "text-best";
	if (result === "LOSS") return "text-blunder";
	return "text-muted";
}
