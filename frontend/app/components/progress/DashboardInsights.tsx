"use client";

import type { ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useDashboardReport } from "@/app/hooks/useDashboardReport";
import {
	Button,
	ChartFrame,
	Message,
	Panel,
	PanelBody,
	PanelHeader,
	Spinner,
} from "@/app/components/ui";
import { TrainingPlanPanel } from "./TrainingPlan";

// The chart stays out of the initial bundle, as on the rating panel.
const LineChart = dynamic(() => import("./LineChart").then((m) => m.LineChart), {
	ssr: false,
	loading: () => <Spinner size="sm" label="Loading chart" />,
});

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

const PHASE_LABELS: Record<string, string> = {
	opening: "Opening",
	middlegame: "Middlegame",
	endgame: "Endgame",
};

const RESULT_LABELS: Record<string, string> = {
	WIN: "Win",
	LOSS: "Loss",
	DRAW: "Draw",
};

function percent(value: number | null, digits = 0): string {
	return value === null ? "n/a" : `${value.toFixed(digits)}%`;
}

function seconds(value: number | null): string {
	if (value === null) return "n/a";
	const minutes = Math.floor(value / 60);
	const rest = Math.round(value % 60);
	return minutes > 0 ? `${minutes}m ${String(rest).padStart(2, "0")}s` : `${rest}s`;
}

function shortDate(iso: string | null): string {
	if (!iso) return "Undated";
	return new Date(iso).toLocaleDateString(undefined, {
		month: "short",
		day: "numeric",
	});
}

function hourLabel(hour: number): string {
	return `${String(hour).padStart(2, "0")}:00`;
}

/** A thin proportion bar; the number beside it stays the source of truth. */
function Meter({ value }: { value: number | null }) {
	const width = value === null ? 0 : Math.max(0, Math.min(100, value));
	return (
		<div className="h-1.5 w-full overflow-hidden rounded-[var(--radius-tight)] bg-raised" aria-hidden="true">
			<div
				className="h-full rounded-[var(--radius-tight)]"
				style={{
					width: `${width}%`,
					background: "var(--accent)",
				}}
			/>
		</div>
	);
}

function PanelEmpty({ children }: { children: ReactNode }) {
	return <p className="px-4 py-6 text-center text-xs text-dim">{children}</p>;
}

/**
 * The eight dashboard reads, all from one server payload. Nothing here
 * computes a statistic: the backend owns every number, so the page cannot
 * disagree with the coaching report beside it. The plan panel is shared with
 * the home dashboard, which shows it on its own.
 */
export function DashboardInsights({
	refreshToken = 0,
	onRetry,
}: {
	/** Bumped by the page's Refresh action to re-read every panel. */
	refreshToken?: number;
	/** Runs the page's refresh; the panel itself cannot re-read. */
	onRetry?: () => void;
} = {}) {
	const { userId, report, failed } = useDashboardReport(refreshToken);

	if (!userId) return null;
	if (failed) {
		return (
			<div className="flex flex-wrap items-center gap-2">
				<Message kind="err">
					Dashboard insights could not be loaded: is the backend running?
				</Message>
				{onRetry && (
					<Button size="sm" onClick={onRetry}>
						Retry
					</Button>
				)}
			</div>
		);
	}
	if (!report) {
		return (
			<p className="flex items-center gap-2 text-xs text-muted">
				<Spinner size="sm" label="Loading dashboard insights" />
				Reading your archive…
			</p>
		);
	}
	const hourGames = report.hours.reduce((sum, hour) => sum + hour.games, 0);
	const phaseMoves = report.accuracyByPhase.reduce((sum, row) => sum + row.moves, 0);

	return (
		<div className="flex flex-col gap-4">
			<TrainingPlanPanel plan={report.plan} />

			<div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
				<Panel>
					<PanelHeader>Rating by time class</PanelHeader>
					<PanelBody className="px-0 py-0">
						{report.ratingByTimeClass.length === 0 ? (
							<PanelEmpty>No rated games yet. Sync an account to fill this.</PanelEmpty>
						) : (
							<table className="w-full text-sm">
								<thead>
									<tr className="border-b border-seam text-left text-[10px] uppercase tracking-wider text-dim">
										<th scope="col" className="px-4 py-2 font-medium">Class</th>
										<th scope="col" className="px-4 py-2 text-right font-medium">Latest</th>
										<th scope="col" className="px-4 py-2 text-right font-medium">Games</th>
										<th scope="col" className="px-4 py-2 text-right font-medium">Win rate</th>
									</tr>
								</thead>
								<tbody className="divide-y divide-seam">
									{report.ratingByTimeClass.map((row) => (
										<tr key={row.timeClass}>
											<td className="px-4 py-2 text-ink">
												{CLASS_LABELS[row.timeClass] ?? row.timeClass}
											</td>
																							<td className="px-4 py-2 text-right font-mono tabular-nums">
													{row.latestRating ?? "n/a"}
													{row.averageRating !== null && (
														<span className="block text-[10px] text-dim">
															avg {row.averageRating}
														</span>
													)}
												</td>
											<td className="px-4 py-2 text-right font-mono tabular-nums text-muted">
												{row.games}
											</td>
																							<td className="px-4 py-2 text-right font-mono tabular-nums">
													{percent(row.winRate, 1)}
												</td>
										</tr>
									))}
								</tbody>
							</table>
						)}
					</PanelBody>
				</Panel>

				<Panel>
					<PanelHeader>Accuracy by phase</PanelHeader>
					<PanelBody>
						{phaseMoves === 0 ? (
							<PanelEmpty>
								No analysed moves yet. Analyse a game to measure each phase.
							</PanelEmpty>
						) : (
							<ul className="flex flex-col gap-3">
								{report.accuracyByPhase.map((row) => (
									<li key={row.phase}>
										<div className="flex items-baseline justify-between gap-3">
											<span className="text-sm text-ink">
												{PHASE_LABELS[row.phase] ?? row.phase}
											</span>
											<span className="font-mono text-sm tabular-nums">
												{percent(row.accuracy ?? null, 1)}
											</span>
										</div>
										<div className="mt-1.5">
											<Meter value={row.accuracy ?? null} />
										</div>
										<p className="mt-1 text-[10px] text-dim">
											{row.moves} moves, {row.avgCentipawnLoss.toFixed(1)} cp average loss
										</p>
									</li>
								))}
							</ul>
						)}
					</PanelBody>
				</Panel>

				<Panel>
					<PanelHeader>Clock usage and time trouble</PanelHeader>
					<PanelBody className="px-0 py-0">
						{report.clock.gamesWithClock === 0 ? (
							<PanelEmpty>
								No clock data in the imported PGNs yet. chess.com games carry it;
								Lichess imports do not.
							</PanelEmpty>
						) : (
							<>
								<dl className="grid grid-cols-3 divide-x divide-seam border-b border-seam">
									<div className="px-3 py-2.5">
										<dt className="text-[10px] text-dim">Per move</dt>
										<dd className="mt-0.5 font-mono text-sm tabular-nums text-ink">
											{seconds(report.clock.averageSecondsPerMove)}
										</dd>
									</div>
									<div className="px-3 py-2.5">
										<dt className="text-[10px] text-dim">Left on clock</dt>
										<dd className="mt-0.5 font-mono text-sm tabular-nums text-ink">
											{seconds(report.clock.averageSecondsLeft)}
										</dd>
									</div>
									<div className="px-3 py-2.5">
										<dt className="text-[10px] text-dim">Losses on time</dt>
										<dd className="mt-0.5 font-mono text-sm tabular-nums text-ink">
											{report.clock.lossesOnTime}
											<span className="ml-1 text-[10px] text-dim">
												{report.clock.shareOfLosses !== null
													? `(${report.clock.shareOfLosses}% of losses)`
													: ""}
											</span>
										</dd>
									</div>
								</dl>
								<ul className="flex flex-col gap-2 px-4 py-3">
									{report.clock.byPhase
										.filter(
											(row) =>
												row.averageSecondsPerMove !== null ||
												row.averageSecondsLeft !== null,
										)
										.map((row) => (
										<li
											key={row.phase}
											className="flex items-baseline justify-between gap-3 text-xs"
										>
											<span className="text-muted">
												{PHASE_LABELS[row.phase] ?? row.phase}
											</span>
											<span className="font-mono tabular-nums text-dim">
												{seconds(row.averageSecondsPerMove)} per move,{" "}
												{seconds(row.averageSecondsLeft)} left
											</span>
										</li>
										))}
								</ul>
								<p className="px-4 pb-3 text-[10px] text-dim">
									Measured on {report.clock.gamesWithClock} games with clock
									comments.
								</p>
							</>
						)}
					</PanelBody>
				</Panel>

				<Panel>
					<PanelBody>
						<ChartFrame
							title="Best hours to play"
							unit="win rate by local hour"
							caption={
								report.bestHour
									? `Best hour: ${hourLabel(report.bestHour.hour)} with ${report.bestHour.winRate}% over ${report.bestHour.games} decisive games.`
									: "Not enough decisive games at any hour yet."
							}
							empty={
								hourGames === 0
									? "No dated games yet. Hour of day is read from each game's played date in your timezone."
									: undefined
							}
						>
							{/* 24 column strip (M57). Each column is full height with
							    the bar growing from its base, so a percentage height
							    resolves against the strip instead of an auto height. */}
							<div
								data-testid="best-hours-strip"
								className="grid h-20 grid-cols-[repeat(24,1fr)] items-end gap-[2px]"
								role="img"
								aria-label="Win rate by local hour of day"
							>
								{report.hours.map((hour) => {
									const isBest = report.bestHour?.hour === hour.hour;
									return (
										<div
											key={hour.hour}
											className="flex h-full flex-col justify-end"
											aria-hidden="true"
										>
											<div
												className="w-full rounded-t-[var(--radius-tight)]"
												style={{
													height: `${hour.winRate ?? 0}%`,
													background: "var(--accent)",
													opacity:
														hour.winRate === null
															? 0.15
															: isBest
																? 1
																: 0.55,
												}}
											/>
										</div>
									);
								})}
							</div>
							<div className="mt-1 flex justify-between font-mono text-[10px] text-dim">
								<span>00</span>
								<span>06</span>
								<span>12</span>
								<span>18</span>
								<span>23</span>
							</div>
						</ChartFrame>
					</PanelBody>
				</Panel>

				<Panel>
					<PanelHeader>Opening win rates</PanelHeader>
					<PanelBody className="px-0 py-0">
						{report.openings.length === 0 ? (
							<PanelEmpty>No analysed openings yet.</PanelEmpty>
						) : (
							<ul className="divide-y divide-seam">
								{report.openings.slice(0, 6).map((opening) => {
									const sample = opening.sampleGameIds?.[0];
									return (
										<li key={opening.name} className="px-4 py-2">
											<div className="flex items-baseline justify-between gap-3">
												{sample ? (
													<Link
														href={`/analyze?gameId=${sample}`}
														className="truncate text-sm text-ink hover:underline"
													>
														{opening.name}
													</Link>
												) : (
													<span className="truncate text-sm text-ink">
														{opening.name}
													</span>
												)}
												<span className="shrink-0 font-mono text-xs tabular-nums">
													{percent(opening.winRate)}
												</span>
											</div>
											<div className="mt-1 flex items-center gap-2">
												<Meter value={opening.winRate} />
												<span className="shrink-0 font-mono text-[10px] text-dim">
													{opening.wins}W {opening.draws}D {opening.losses}L
												</span>
											</div>
										</li>
									);
								})}
							</ul>
						)}
					</PanelBody>
				</Panel>

				<Panel>
					<PanelBody>
						<ChartFrame
							title="Puzzle rating trend"
							unit="rating"
							readout={`${report.puzzle.solved} solved · rating ${report.puzzle.rating}`}
							caption="The rating is rebuilt from your rated solves."
							empty={
								report.puzzle.trend.length === 0
									? "Solve a puzzle to start the trend."
									: undefined
							}
						>
							<LineChart
								series={report.puzzle.trend.map((point) => ({
									x: point.date,
									y: point.rating,
								}))}
								height={110}
							/>
						</ChartFrame>
					</PanelBody>
				</Panel>

				<Panel className="lg:col-span-2">
					<PanelHeader>Recent games with biggest swing</PanelHeader>
					<PanelBody className="px-0 py-0">
						{report.swings.length === 0 ? (
							<PanelEmpty>
								No completed analysis yet. Analyse a game to see its largest eval
								swing.
							</PanelEmpty>
						) : (
							<ul className="divide-y divide-seam">
								{report.swings.map((swing) => (
									<li key={swing.gameId} className="px-4 py-2.5">
										<div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
											<Link
												href={`/analyze?gameId=${swing.gameId}`}
												className="text-sm font-medium text-ink hover:underline"
											>
												{swing.opponent ?? "Unknown opponent"} · {swing.move.san}
											</Link>
											<span className="font-mono text-sm tabular-nums text-blunder">
												{swing.swingPawns.toFixed(1)} pawn swing
											</span>
										</div>
										<p className="mt-0.5 text-[10px] text-dim">
											{shortDate(swing.playedAt)}
											{swing.timeClass
												? ` · ${CLASS_LABELS[swing.timeClass] ?? swing.timeClass}`
												: ""}
											{swing.result
												? ` · ${RESULT_LABELS[swing.result] ?? swing.result}`
												: ""}
											{swing.opening ? ` · ${swing.opening}` : ""}
											{swing.accuracy !== null
												? ` · ${swing.accuracy.toFixed(1)}% accuracy`
												: ""}
										</p>
									</li>
								))}
							</ul>
						)}
					</PanelBody>
				</Panel>
			</div>
		</div>
	);
}

export default DashboardInsights;
