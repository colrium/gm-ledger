/**
 * Shared display names for Lichess puzzle theme slugs. Every surface that
 * prints a theme reads through here (M57), so a raw slug such as `short`
 * never reaches the page. Length categories and mate counts get full names:
 * `short` is a puzzle length, not a theme a player can picture.
 */
const SPECIAL_LABELS: Record<string, string> = {
	all: "All puzzles",
	short: "Short puzzles",
	long: "Long puzzles",
	veryLong: "Very long puzzles",
	mateIn1: "Mate in 1",
	mateIn2: "Mate in 2",
	mateIn3: "Mate in 3",
	mateIn4: "Mate in 4",
	mateIn5: "Mate in 5",
};

export function puzzleThemeLabel(theme: string): string {
	const special = SPECIAL_LABELS[theme];
	if (special) return special;
	const words = theme
		.replace(/([a-z0-9])([A-Z])/g, "$1 $2")
		.replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
		.replace(/([a-zA-Z])([0-9])/g, "$1 $2")
		.replace(/[_-]+/g, " ")
		.trim()
		.toLowerCase();
	if (!words) return theme;
	return words.charAt(0).toUpperCase() + words.slice(1);
}
