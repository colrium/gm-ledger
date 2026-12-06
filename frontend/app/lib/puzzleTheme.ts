/** Lichess themes are camelCase (`backRankMate`); show them as words. */
export function puzzleThemeLabel(theme: string): string {
	return theme
		.replace(/([A-Z])/g, " $1")
		.replace(/^./, (c) => c.toUpperCase())
		.trim();
}
