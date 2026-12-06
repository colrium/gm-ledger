"use client";

import Link from "next/link";
import { useEffect } from "react";
import Icon from "@mdi/react";
import { mdiCheck, mdiChevronRight } from "@mdi/js";
import { PgnImport } from "@/app/components/Analysis/PgnImport";
import { ReviewDueCard } from "@/app/components/Review/ReviewDueCard";
import { TodayTrainingPlan } from "@/app/components/progress/TrainingPlan";
import {
	Button,
	EmptyState,
	PageTitle,
	Panel,
	PanelBody,
	PanelHeader,
	SampleNotice,
} from "@/app/components/ui";
import { useLinkedAccounts } from "@/app/store/accountStore";
import { useAnalysisStore } from "@/app/store/analysisStore";
import { useGoalsStore } from "@/app/store/goalsStore";

/**
 * The dashboard is a work surface, not a poster: it says what is loaded, what
 * is next, and exactly how far through setup this account is. Every line of it
 * is real state: nothing here is decorated, and nothing here is invented.
 */
export default function DashboardPage() {
	const moves = useAnalysisStore((s) => s.moves);
	const currentPly = useAnalysisStore((s) => s.currentPly);
	const evals = useAnalysisStore((s) => s.evals);
	const isSample = useAnalysisStore((s) => s.isSample);
	const accounts = useLinkedAccounts();
	const goals = useGoalsStore((s) => s.goals);
	const loadGoals = useGoalsStore((s) => s.load);

	useEffect(() => {
		void loadGoals();
	}, [loadGoals]);

	const analyzedCount = Object.keys(evals).length;
	const sessionLoaded = moves.length > 0;

	const steps = [
		{
			done: accounts.length > 0,
			label: "Connect your chess.com or Lichess account",
			detail:
				accounts.length > 0
					? `${accounts.length} linked. Games import from there.`
					: "GML reads your public archive by username: no password.",
			href: "/settings",
		},
		{
			done: sessionLoaded,
			label: "Load a game to review",
			detail: sessionLoaded
				? `${moves.length} plies loaded.`
				: "Paste PGN below, open one from your library, or play a game.",
			href: "/library",
		},
		{
			done: analyzedCount > 0,
			label: "Read the engine's verdict move by move",
			detail:
				analyzedCount > 0
					? `${analyzedCount} positions evaluated.`
					: "Step through a loaded game; each position is scored as you go.",
			href: "/analyze",
		},
		{
			done: goals.length > 0,
			label: "Adopt one suggestion as a goal",
			detail:
				goals.length > 0
					? `${goals.length} active.`
					: "Coaching suggestions become goals you can hold yourself to.",
			href: "/progress",
		},
	];

	return (
		<div className="mx-auto flex w-full max-w-[1180px] flex-col gap-6 px-4 py-6 sm:px-6">
			<PageTitle
				title="Dashboard"
				description="Import a game, read what the engine made of it, and keep the ledger of what to fix next."
			/>

			<div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
				<div className="flex min-w-0 flex-col gap-4">
					<TodayTrainingPlan />

					<Panel>
						<PanelHeader
							action={
								sessionLoaded ? (
									<Link href="/analyze">
										<Button size="sm" variant="primary">
											Open workspace
											<Icon
												path={mdiChevronRight}
												size="0.75rem"
												className="shrink-0"
											/>
										</Button>
									</Link>
								) : null
							}
						>
							This session
						</PanelHeader>
						<PanelBody>
							{sessionLoaded ? (
								<div className="flex flex-col gap-3">
									{isSample && (
										<SampleNotice>
											The study game is synthetic: a real
											game with illustrative evaluations.
											Paste a PGN to replace it with your
											own.
										</SampleNotice>
									)}
									<div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
										<dl className="flex flex-wrap gap-x-8 gap-y-2">
											<div>
												<dt className="text-xs text-dim">
													{isSample
														? "Study game"
														: "Game loaded"}
												</dt>
												<dd className="font-mono text-sm text-ink">
													{moves.length} plies
												</dd>
											</div>
											<div>
												<dt className="text-xs text-dim">
													Position
												</dt>
												<dd className="font-mono text-sm text-ink">
													{currentPly === 0
														? "start"
														: `${Math.ceil(currentPly / 2)}${
																currentPly %
																	2 ===
																1
																	? "."
																	: "…"
															} ${moves[currentPly - 1]}`}
												</dd>
											</div>
											<div>
												<dt className="text-xs text-dim">
													Positions scored
												</dt>
												<dd className="font-mono text-sm text-ink">
													{analyzedCount}
												</dd>
											</div>
										</dl>
										<Link
											href="/analyze"
											className="text-sm font-medium text-accent hover:underline"
										>
											Continue reviewing →
										</Link>
									</div>
								</div>
							) : (
								<div className="flex flex-col gap-3">
									<p className="text-sm text-muted">
										No game loaded. Paste a PGN and it is on
										the board immediately: the fastest way
										into GML.
									</p>
									<PgnImport />
									<p className="text-xs text-dim">
										Or open the{" "}
										<Link
											href="/analyze"
											className="font-medium text-accent hover:underline"
										>
											study game
										</Link>{" "}
										to see how a reviewed position reads
										before you load your own.
									</p>
								</div>
							)}
						</PanelBody>
					</Panel>

					<ReviewDueCard />

					<Panel>
						<PanelHeader
							action={
								<Link href="/progress">
									<span className="text-xs font-medium text-accent hover:underline">
										All goals
									</span>
								</Link>
							}
						>
							Active goals
						</PanelHeader>
						<PanelBody className="px-0 py-0">
							{goals.length === 0 ? (
								<div className="p-4">
									<EmptyState
										title="No active goals"
										body="GML suggests a small number of things to work on from your analyzed moves. Adopt one and it appears here."
										action={
											<Link href="/progress">
												<Button size="sm">
													See suggestions
												</Button>
											</Link>
										}
									/>
								</div>
							) : (
								<ul className="divide-y divide-seam">
									{goals.slice(0, 4).map((g) => (
										<li key={g.id} className="px-4 py-2.5">
											<p className="text-sm text-ink">
												{g.title}
											</p>
											{"detail" in g && g.detail && (
												<p className="mt-0.5 max-w-[68ch] text-xs text-muted">
													{g.detail}
												</p>
											)}
										</li>
									))}
								</ul>
							)}
						</PanelBody>
					</Panel>
				</div>

				<Panel className="lg:sticky lg:top-20">
					<PanelHeader>Setup</PanelHeader>
					<PanelBody className="px-0 py-0">
						<ol className="divide-y divide-seam">
							{steps.map((step, i) => (
								<li key={step.label}>
									<Link
										href={step.href}
										className="flex gap-3 px-4 py-3 transition-colors hover:bg-raised/60"
									>
										<span
											aria-hidden="true"
											className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[9px] font-semibold ${
												step.done
													? "border-best bg-best text-canvas"
													: "border-seam-strong text-dim"
											}`}
										>
											{step.done ? (
												<Icon
													path={mdiCheck}
													size="0.625rem"
													className="shrink-0"
												/>
											) : (
												i + 1
											)}
										</span>
										<span className="min-w-0">
											<span
												className={`block text-sm font-medium ${
													step.done
														? "text-muted line-through"
														: "text-ink"
												}`}
											>
												{step.label}
											</span>
											<span className="mt-0.5 block text-xs text-dim">
												{step.detail}
											</span>
										</span>
									</Link>
								</li>
							))}
						</ol>
					</PanelBody>
				</Panel>
			</div>
		</div>
	);
}
