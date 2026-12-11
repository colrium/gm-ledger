"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import { mdiCheck, mdiChevronRight, mdiEyeOutline } from "@mdi/js";
import { PgnImport } from "@/app/components/Analysis/PgnImport";
import { ReviewDueCard } from "@/app/components/Review/ReviewDueCard";
import { TodayTrainingPlan } from "@/app/components/progress/TrainingPlan";
import {
	Button,
	EmptyState,
	LeaderRow,
	PageTitle,
	Panel,
	PanelBody,
	PanelHeader,
	ResultMark,
	SampleNotice,
	Spinner,
} from "@/app/components/ui";
import { api, type GameSummary } from "@/app/lib/api";
import { useDashboardReport } from "@/app/hooks/useDashboardReport";
import { useLinkedAccounts } from "@/app/store/accountStore";
import { useAnalysisStore } from "@/app/store/analysisStore";
import { useGoalsStore } from "@/app/store/goalsStore";

const CLASS_LABELS: Record<string, string> = {
	BULLET: "Bullet",
	BLITZ: "Blitz",
	RAPID: "Rapid",
	CLASSICAL: "Classical",
	CORRESPONDENCE: "Correspondence",
	DAILY: "Daily",
	ULTRA_BULLET: "Ultra bullet",
	UNKNOWN: "Unknown",
};

/** Rating by time class as leader rows (M56). The dashboard payload carries
 *  no per-class series, so there is no sparkline to draw honestly here. */
function RatingByTimeClassPanel() {
	const { userId, report, failed } = useDashboardReport();
	return (
		<Panel>
			<PanelHeader>Rating by time class</PanelHeader>
			<PanelBody>
				{!userId ? (
					<p className="text-sm text-muted">
						Sign in and sync an account to read your ratings.
					</p>
				) : !report ? (
					failed ? (
						<p className="text-sm text-muted">
							Ratings are unavailable while the backend is offline.
						</p>
					) : (
						<span className="flex items-center gap-2 text-xs text-dim">
							<Spinner size="sm" label="Loading ratings" />
							Reading your archive…
						</span>
					)
				) : report.ratingByTimeClass.length === 0 ? (
					<p className="text-sm text-muted">
						No rated games yet. Sync an account to fill this.
					</p>
				) : (
					<ul className="flex flex-col gap-2.5">
						{report.ratingByTimeClass.map((row) => (
							<li key={row.timeClass}>
								<LeaderRow
									label={CLASS_LABELS[row.timeClass] ?? row.timeClass}
									value={row.latestRating ?? "n/a"}
									hint={`${row.games} games${
										row.winRate !== null
											? ` · ${(row.winRate).toFixed(1)}% win rate`
											: ""
									}`}
								/>
							</li>
						))}
					</ul>
				)}
			</PanelBody>
		</Panel>
	);
}

function resultMarkFor(result: GameSummary["result"]) {
	if (result === "WIN") return <ResultMark result="win" />;
	if (result === "DRAW") return <ResultMark result="draw" />;
	if (result === "LOSS" || result === "TIMEOUT" || result === "FORFEIT") {
		return <ResultMark result="loss" />;
	}
	return <span className="text-xs text-dim">—</span>;
}

/** Recent games as a scoresheet strip with result marks (M56). */
function RecentGamesStrip() {
	const [games, setGames] = useState<GameSummary[] | null>(null);
	useEffect(() => {
		let cancelled = false;
		api
			.listGamesPage({ take: 8 })
			.then((page) => {
				if (!cancelled) setGames(page.data);
			})
			.catch(() => {
				if (!cancelled) setGames([]);
			});
		return () => {
			cancelled = true;
		};
	}, []);
	return (
		<Panel>
			<PanelHeader
				action={
					<Link href="/library">
						<span className="text-xs font-medium text-accent hover:underline">
							All games
						</span>
					</Link>
				}
			>
				Recent games
			</PanelHeader>
			<PanelBody className="px-0 py-0">
				{games === null ? (
					<p className="px-5 py-4 text-sm text-dim">Reading your latest games…</p>
				) : games.length === 0 ? (
					<p className="px-5 py-4 text-sm text-muted">
						No games are readable here yet. Sync an account or load a game
						in the library.
					</p>
				) : (
					<ul className="divide-y divide-seam">
						{games.map((game) => (
							<li key={game.id}>
								<Link
									href={`/analyze?gameId=${encodeURIComponent(game.id)}`}
									className="flex items-center gap-3 px-5 py-2.5 transition-colors hover:bg-raised/60"
								>
									{resultMarkFor(game.result)}
									<span className="min-w-0 flex-1 truncate text-sm text-ink">
										{game.whiteUsername ?? "White"} vs{" "}
										{game.blackUsername ?? "Black"}
										{game.openingName && (
											<span className="text-dim"> · {game.openingName}</span>
										)}
									</span>
									{game.hasAnalysis && (
										<span className="hidden shrink-0 text-[11px] text-dim sm:inline">
											Analysed
										</span>
									)}
									<span className="shrink-0 font-mono text-[11px] text-dim tabular-nums">
										{game.playedAt
											? new Date(game.playedAt).toLocaleDateString("en-GB")
											: ""}
									</span>
								</Link>
							</li>
						))}
					</ul>
				)}
			</PanelBody>
		</Panel>
	);
}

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

	const today = new Date().toLocaleDateString("en-GB", {
		weekday: "short",
		day: "numeric",
		month: "short",
		year: "numeric",
	});

	return (
		<div className="mx-auto flex w-full max-w-[1240px] flex-col gap-8 px-4 py-6 sm:px-6">
			<PageTitle
				title="Dashboard"
				meta={today}
				description="Import a game, read what the engine made of it, and keep the ledger of what to fix next."
				action={
					<Link href="/session">
						<Button variant="primary">Today&apos;s session</Button>
					</Link>
				}
			/>

			<div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
				<div className="flex min-w-0 flex-col gap-4 lg:col-span-7">
					<TodayTrainingPlan />

					<ReviewDueCard />

					<Link
						href="/vision"
						className="plate flex items-center gap-3 rounded-[var(--radius-panel)] px-5 py-3.5 transition-colors hover:bg-raised/60"
					>
						<Icon path={mdiEyeOutline} size="1.25rem" className="shrink-0 text-accent" />
						<span className="min-w-0 flex-1">
							<span className="block text-sm font-medium text-ink">Vision drills</span>
							<span className="mt-0.5 block text-xs text-muted">
								Coordinates, knight paths and blindfold recall at your server level.
							</span>
						</span>
						<Icon path={mdiChevronRight} size="1rem" className="shrink-0 text-dim" />
					</Link>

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
								<ul className="flex flex-col gap-2.5 px-5 py-4">
									{goals.slice(0, 4).map((g) => (
										<li key={g.id}>
											<LeaderRow
												label={g.title}
												value="Active"
												hint={"detail" in g ? g.detail : undefined}
											/>
										</li>
									))}
								</ul>
							)}
						</PanelBody>
					</Panel>
				</div>

				<div className="flex flex-col gap-4 lg:col-span-5">
					<RatingByTimeClassPanel />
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

			<RecentGamesStrip />
		</div>
	);
}
