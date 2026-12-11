"use client";

import { useEffect, useState } from "react";
import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import { mdiArrowDown, mdiArrowUp } from "@mdi/js";
import {
	Button,
	LeaderRow,
	Message,
	Panel,
	PanelBody,
	PanelHeader,
	Spinner,
	useToast,
} from "@/app/components/ui";
import { insightsApi, type WeeklyReport } from "@/app/lib/insightsApi";
import { useAccountStore } from "@/app/store/accountStore";
import { renderWeeklyCard, weeklyCardModel } from "@/app/lib/weeklyCard";

/**
 * The weekly report: measured facts for seven days, and one button that draws
 * the same facts onto an image. Nothing is estimated or added for the card.
 */
export function WeeklyReportCard() {
	const userId = useAccountStore((s) => s.userId);
	const [report, setReport] = useState<WeeklyReport | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [saved, setSaved] = useState(false);
	const toast = useToast();

	useEffect(() => {
		if (!userId) return;
		let active = true;
		insightsApi
			.weekly(userId)
			.then((payload) => {
				if (active) setReport(payload);
			})
			.catch((err: Error) => {
				if (active) setError(err.message);
			});
		return () => {
			active = false;
		};
	}, [userId]);

	const download = () => {
		if (!report) return;
		const canvas = renderWeeklyCard(weeklyCardModel(report));
		const link = document.createElement("a");
		link.download = `gml-week-${report.to}.png`;
		link.href = canvas.toDataURL("image/png");
		link.click();
		setSaved(true);
		toast("Week saved as an image.", "success");
	};

	if (error) {
		return <Message kind="err">{error} Start the backend and reload.</Message>;
	}

	if (!report) {
		return (
			<span className="flex items-center gap-2 text-xs text-dim">
				<Spinner size="sm" label="Loading weekly report" />
				Collecting the last seven days…
			</span>
		);
	}

	const training =
		report.puzzlesSolved +
		report.reviewPasses +
		report.bookPasses +
		report.endgameAttempts;

	return (
		<div className="flex w-full flex-col gap-4">
			<Panel>
				<PanelBody className="flex flex-col gap-2.5">
					<LeaderRow
						label="Record"
						value={`${report.wins}W ${report.draws}D ${report.losses}L`}
						hint={`${report.draws} draw${report.draws === 1 ? "" : "s"} from ${report.games} games`}
					/>
					<LeaderRow
						label="Accuracy"
						value={
							report.averageAccuracy === null
								? "not measured"
								: `${report.averageAccuracy}%`
						}
						hint="Mean of your analysed games this week"
					/>
					<LeaderRow
						label="Training"
						value={`${training} reps`}
						hint={`${report.puzzlesSolved} puzzles · ${report.reviewPasses} reviews · ${report.bookPasses} book · ${report.endgameAttempts} endgames`}
					/>
					<LeaderRow
						label="Rating"
						value={
							report.ratingDelta === null ? (
								"no reading"
							) : (
								<span className="inline-flex items-center gap-1">
									{report.ratingDelta > 0 && (
										<Icon path={mdiArrowUp} size="0.875rem" />
									)}
									{report.ratingDelta < 0 && (
										<Icon path={mdiArrowDown} size="0.875rem" />
									)}
									{`${report.ratingDelta > 0 ? "+" : ""}${report.ratingDelta}`}
								</span>
							)
						}
						hint={
							report.ratingEnd === null
								? "No rating reading in the window"
								: `${report.ratingStart} to ${report.ratingEnd}`
						}
					/>
				</PanelBody>
			</Panel>

			<Panel>
				<PanelHeader
					action={
						<Button size="sm" onClick={download}>
							{saved ? "Saved" : "Download image"}
						</Button>
					}
				>
					Week of {report.from} to {report.to}
				</PanelHeader>
				<PanelBody className="flex flex-col gap-3">
					<div className="rounded-[var(--radius-card)] border border-seam bg-inset p-5">
						<p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">
							Grand Master Ledger
						</p>
						<h2 className="mt-1 text-xl font-semibold text-ink">Your week</h2>
						<ul className="mt-4 space-y-2">
							{report.highlights.length === 0 && (
								<li className="text-sm text-muted">
									No games or training were recorded this week.
								</li>
							)}
							{report.highlights.map((line) => (
								<li key={line} className="text-sm text-ink">
									{line}
								</li>
							))}
						</ul>
						{report.bestGame && (
							<p className="mt-4 text-xs text-muted">
								Best accuracy: {report.bestGame.accuracy}% in{" "}
								{report.bestGame.opening ?? "an unnamed opening"} ({report.bestGame.result?.toLowerCase() ?? "unfinished"}).
							</p>
						)}
						<p className="mt-4 border-t border-seam pt-3 text-[10px] text-dim">
							Built only from measured facts: stored results, stored analysis and
							your training rows.
						</p>
					</div>
					<p className="text-[11px] text-dim">
						{report.streakDays > 0
							? `Current training streak: ${report.streakDays} day${report.streakDays === 1 ? "" : "s"}.`
							: "No training streak yet."}
					</p>
				</PanelBody>
			</Panel>
		</div>
	);
}

export default WeeklyReportCard;
