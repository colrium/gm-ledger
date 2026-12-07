"use client";

import type { GameSummary } from "@/app/lib/api";

/**
 * The signed-in player's accuracy in each analysed game, oldest first. A game
 * is only counted when one of the linked usernames is on the board, because
 * `accuracyWhite`/`accuracyBlack` are colour-bound while `result` is not.
 */
export function ownAccuracies(
	games: GameSummary[],
	usernames: string[],
): number[] {
	const names = new Set(usernames.map((name) => name.toLowerCase()));
	const ordered = [...games].sort((a, b) =>
		(a.playedAt ?? "").localeCompare(b.playedAt ?? ""),
	);
	const values: number[] = [];
	for (const game of ordered) {
		if (game.analysisStatus !== "COMPLETED") continue;
		const white = game.whiteUsername?.toLowerCase();
		const black = game.blackUsername?.toLowerCase();
		const value =
			white && names.has(white)
				? game.accuracyWhite
				: black && names.has(black)
					? game.accuracyBlack
					: null;
		if (typeof value === "number" && Number.isFinite(value)) {
			values.push(value);
		}
	}
	return values;
}

/**
 * A one-line read of the page's analysed games: your average accuracy and the
 * shape of it over the games shown. Page-scoped on purpose: the library pages
 * through a server stream and never loads the archive to draw a chart.
 */
export function AccuracyStrip({
	games,
	usernames,
}: {
	games: GameSummary[];
	usernames: string[];
}) {
	const values = ownAccuracies(games, usernames);
	if (values.length < 2) return null;

	const average = Math.round(
		values.reduce((sum, value) => sum + value, 0) / values.length,
	);
	const min = Math.round(Math.min(...values));
	const max = Math.round(Math.max(...values));
	const span = max - min || 1;
	const points = values
		.map((value, index) => {
			const x = values.length === 1 ? 50 : (index / (values.length - 1)) * 100;
			const y = 26 - ((value - min) / span) * 22;
			return `${x.toFixed(1)},${y.toFixed(1)}`;
		})
		.join(" ");

	return (
		<div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-seam px-3 py-2.5">
			<div className="shrink-0">
				<p className="text-[11px] font-medium text-dim">
					Your accuracy · this page
				</p>
				<p className="font-mono text-sm font-medium text-ink">{average}%</p>
			</div>
			<svg
				role="img"
				aria-label={`Accuracy over ${values.length} analysed games on this page: ${min}% to ${max}%`}
				viewBox="0 0 100 28"
				preserveAspectRatio="none"
				className="h-7 min-w-24 max-w-64 flex-1"
			>
				<polyline
					points={points}
					fill="none"
					stroke="var(--accent)"
					strokeWidth="1.5"
					strokeLinejoin="round"
					strokeLinecap="round"
					vectorEffect="non-scaling-stroke"
				/>
			</svg>
			<p className="shrink-0 font-mono text-[11px] text-dim">
				{values.length} analysed · {min}–{max}%
			</p>
		</div>
	);
}

export default AccuracyStrip;
