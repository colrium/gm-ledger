"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import { mdiTarget } from "@mdi/js";
import { Panel, PanelBody, PanelHeader } from "@/app/components/ui";
import { puzzlesApi, type PuzzleThemeStats } from "@/app/lib/puzzlesApi";
import { puzzleThemeLabel } from "@/app/lib/puzzleTheme";
import { useAccountStore } from "@/app/store/accountStore";

/**
 * The bridge from coaching to practice: the theme the player is worst at
 * (from their own puzzle stats) deep-links the trainer filtered to it. With no
 * puzzle history yet it still opens the trainer, without inventing a weakness.
 */
export function PuzzleDrillCard() {
	const signedIn = useAccountStore((s) => s.userId !== null);
	const [weakest, setWeakest] = useState<PuzzleThemeStats | null>(null);

	useEffect(() => {
		if (!signedIn) return;
		let cancelled = false;
		puzzlesApi
			.stats()
			.then((stats) => {
				if (cancelled) return;
				const ranked = stats.themes
					.filter((t) => t.attempted >= 2)
					.sort((a, b) => a.accuracy - b.accuracy);
				setWeakest(ranked[0] ?? null);
			})
			.catch(() => {
				/* no stats yet: the generic trainer link still works */
			});
		return () => {
			cancelled = true;
		};
	}, [signedIn]);

	const href = weakest
		? `/puzzles?theme=${encodeURIComponent(weakest.theme)}`
		: "/puzzles";

	return (
		<Panel>
			<PanelHeader>Practice</PanelHeader>
			<PanelBody className="flex flex-wrap items-center justify-between gap-3">
				<div className="min-w-0">
					<p className="text-sm font-medium text-ink">
						{weakest
							? `Weakest theme: ${puzzleThemeLabel(weakest.theme)}`
							: "Tactics trainer"}
					</p>
					<p className="text-xs text-muted">
						{weakest
							? `${Math.round(weakest.accuracy * 100)}% solved over ${weakest.attempted} attempts: drill it in the puzzle trainer.`
							: signedIn
								? "Solve server-judged puzzles; repeated themes become your weak-theme drill."
								: "Sign in to get puzzles picked for your weakest theme."}
					</p>
				</div>
				<Link
					href={href}
					className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-tight)] bg-raised px-3 text-xs font-medium text-ink transition-colors hover:bg-raised/70"
				>
					<Icon path={mdiTarget} size="0.875rem" className="shrink-0" />
					Open puzzles
				</Link>
			</PanelBody>
		</Panel>
	);
}

export default PuzzleDrillCard;
