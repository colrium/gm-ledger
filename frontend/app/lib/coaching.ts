/**
 * The coaching endpoint returns a report and a ranked weakness profile. These
 * mappers only reshape that payload for the page — detection and thresholds
 * live in the backend (`weaknesses.ts`), so the UI cannot drift from it.
 */

import type {
	ApiSuggestion,
	PatternCard,
	Suggestion,
	Weakness,
} from "./progressApi";

/**
 * One card per backend weakness, in the backend's severity order. No signal is
 * re-derived here: a card exists exactly when the backend named a weakness.
 */
export function toPatternCards(weaknesses: Weakness[] | null): PatternCard[] {
	if (!weaknesses) return [];
	return weaknesses.map((weakness) => ({
		id: weakness.id,
		title: weakness.title,
		detail: weakness.detail,
		severity: weakness.severity,
		weakness,
	}));
}

const CATEGORY_BY_KIND: Record<string, Suggestion["category"]> = {
	opening: "openings",
	"blunder-square": "tactics",
	phase: "general",
	accuracy: "tactics",
	"time-trouble": "time",
	info: "general",
};

/**
 * The backend seeds one suggestion per weakness and reuses the weakness id as
 * the suggestion id, so a weakness-backed suggestion restates a card. Keep
 * only what the cards do not cover (for example the "analyze more games"
 * hint) so each weakness appears once on the page.
 */
export function toUncoveredSuggestions(
	suggestions: Suggestion[],
	weaknesses: Weakness[] | null,
): Suggestion[] {
	if (!weaknesses || weaknesses.length === 0) return suggestions;
	const covered = new Set(weaknesses.map((w) => w.id));
	return suggestions.filter((s) => !covered.has(s.id));
}

/** Stable ids so "set as goal" can remember what has already been adopted. */
export function toSuggestions(items: ApiSuggestion[] | null): Suggestion[] {
	if (!items) return [];
	return items.map((s) => ({
		id: s.id ?? `${s.kind}:${s.title}`,
		title: s.title,
		detail: s.detail,
		category: CATEGORY_BY_KIND[s.kind] ?? "general",
		actionable: s.kind !== "info",
		...(s.puzzleTheme ? { puzzleTheme: s.puzzleTheme } : {}),
	}));
}
