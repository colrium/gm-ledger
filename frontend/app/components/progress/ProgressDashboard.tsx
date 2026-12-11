"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
	progressApi,
	type ProgressSnapshot,
	type ProgressSummary,
} from "@/app/lib/progressApi";
import {
	SAMPLE_ACCURACY,
	SAMPLE_RATING,
	SAMPLE_SUMMARY,
} from "@/app/lib/sampleData";
import { useAccountStore, useLinkedAccounts } from "@/app/store/accountStore";
import {
	Button,
	ChartFrame,
	EmptyState,
	Panel,
	PanelBody,
	SampleNotice,
	Spinner,
} from "@/app/components/ui";

// Charts render only once progress data arrives, so they stay out of the
// initial progress bundle.
const LineChart = dynamic(() => import("./LineChart").then((m) => m.LineChart), {
	ssr: false,
	loading: () => <Spinner size="sm" label="Loading chart" />,
});

/** One stat row separated by seams: never three separate cards. */
function StatStrip({
	stats,
}: {
	stats: { label: string; value: string; tone?: string }[];
}) {
	return (
		<dl className="grid grid-cols-2 divide-x divide-seam sm:grid-cols-3">
			{stats.map((stat) => (
				<div key={stat.label} className="px-4 py-3">
					<dt className="text-xs text-dim">{stat.label}</dt>
					<dd
						className="mt-0.5 font-mono text-xl font-semibold tabular-nums"
						style={{ color: stat.tone ?? "var(--text)" }}
					>
						{stat.value}
					</dd>
				</div>
			))}
		</dl>
	);
}

export function ProgressDashboard({
	refreshToken = 0,
}: {
	/** Bumped by the page's Refresh action to re-read the timeline. */
	refreshToken?: number;
} = {}) {
	const accounts = useLinkedAccounts();
	const userId = useAccountStore((s) => s.userId);
	const timezone = useAccountStore((s) => s.timezone);

	const [snapshots, setSnapshots] = useState<ProgressSnapshot[] | null>(null);
	const [summary, setSummary] = useState<ProgressSummary | null>(null);
	const [loading, setLoading] = useState(false);

	useEffect(() => {
		// Progress is per user: fetch as soon as there is a session. The linked
		// account cache is a separate, slower store, so gating on it left a fresh
		// profile showing samples even though the server had real snapshots.
		//
		// The deps below are the only guard on purpose. A ref that remembered
		// the last read made React's development remount skip the second run,
		// and the first run's read had been cancelled by its cleanup, so the
		// dashboard never got its rows and kept the samples on screen.
		const uid = userId;
		if (!uid) return;
		let cancelled = false;
		(async () => {
			setLoading(true);
			const [timeline, sum] = await Promise.all([
				progressApi.timeline(uid).catch(() => null),
				progressApi.summary(uid).catch(() => null),
			]);
			if (cancelled) return;
			// A failed refresh keeps the numbers on screen instead of swapping
			// them for samples halfway through a session.
			if (timeline) setSnapshots(timeline);
			if (sum) setSummary(sum);
			setLoading(false);
		})();
		return () => {
			cancelled = true;
		};
	}, [refreshToken, userId]);

	const connected = accounts.length > 0;
	const hasRealData = (snapshots?.length ?? 0) > 0;

	const ratingSeries = useMemo(
		() =>
			hasRealData
				? (snapshots ?? []).map((s) => ({ x: s.date, y: s.rating ?? null }))
				: SAMPLE_RATING,
		[snapshots, hasRealData],
	);
	const accuracySeries = useMemo(
		() =>
			hasRealData
				? (snapshots ?? []).map((s) => ({
						x: s.date,
						y: s.averageAccuracy ?? null,
					}))
				: SAMPLE_ACCURACY,
		[snapshots, hasRealData],
	);

	const liveSummary = hasRealData ? summary : null;

	return (
		<div className="flex flex-col gap-4">
			{loading && (
				<p className="flex items-center gap-2 text-xs text-muted">
					<Spinner size="sm" label="Loading progress" />
					Reading your snapshots…
				</p>
			)}

			{/* Sample figures are shown only when there is nothing real yet, and
			    they are labelled every time they appear. */}
			{!connected && !hasRealData && (
				<EmptyState
					title="Connect a chess.com or Lichess account to track your own progress"
					body="Until then, this surface shows synthetic sample figures so you can see what GML measures. They describe nobody."
					action={
						<div className="flex flex-wrap gap-2">
							<Link href="/settings">
								<Button size="sm" variant="primary">
									Connect account
								</Button>
							</Link>
							<Link href="/analyze">
								<Button size="sm">Analyze a game instead</Button>
							</Link>
						</div>
					}
				/>
			)}

			{!hasRealData && <SampleNotice />}

			{hasRealData ? (
				<Panel>
					<StatStrip
						stats={[
							{
								label: "Games (30d)",
								value: liveSummary?.gamesPlayed != null
									? String(liveSummary.gamesPlayed)
									: "Not available",
							},
							{
								label: "Average accuracy",
								value:
									liveSummary?.averageAccuracy != null
										? `${liveSummary.averageAccuracy.toFixed(1)}%`
										: "Not available",
							},
							{
								label: "Win rate",
								value:
									liveSummary?.winRate != null
										? `${liveSummary.winRate.toFixed(0)}%`
										: "Not available",
							},
						]}
					/>
				</Panel>
			) : (
				!loading && (
					<Panel>
						<StatStrip
							stats={[
								{ label: "Games (30d)", value: String(SAMPLE_SUMMARY.gamesPlayed) },
								{
									label: "Average accuracy",
									value: `${SAMPLE_SUMMARY.averageAccuracy.toFixed(1)}%`,
								},
								{
									label: "Win rate",
								value: `${SAMPLE_SUMMARY.winRate.toFixed(0)}%`,
								},
							]}
						/>
					</Panel>
				)
			)}

			<div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
				<Panel>
					<PanelBody>
						<ChartFrame
							title="Rating"
							unit="Elo"
							caption="Stored rating snapshots, one point per played day."
							empty={
								hasRealData &&
								ratingSeries.every((point) => point.y === null)
									? "No rating snapshots yet. Sync and analyse games to start the line."
									: undefined
							}
						>
							<LineChart series={ratingSeries} />
						</ChartFrame>
					</PanelBody>
				</Panel>
				<Panel>
					<PanelBody>
						<ChartFrame
							title="Accuracy"
							unit="percent"
							caption="Mean accuracy of analysed games per snapshot day."
							empty={
								hasRealData &&
								accuracySeries.every((point) => point.y === null)
									? "No accuracy snapshots yet. Analyse a game to start the line."
									: undefined
							}
						>
							<LineChart series={accuracySeries} unit="%" precision={1} />
						</ChartFrame>
					</PanelBody>
				</Panel>
			</div>

			{hasRealData && (
				<p className="text-xs text-muted">
					Snapshots are built by the backend once games are synced and analyzed.
					Chart days use {timezone ?? "the server's UTC"}.
				</p>
			)}
		</div>
	);
}

export default ProgressDashboard;
