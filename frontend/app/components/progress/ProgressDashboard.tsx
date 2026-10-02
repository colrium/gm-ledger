"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
	progressApi,
	type ProgressSnapshot,
	type ProgressSummary,
} from "@/app/lib/progressApi";
import { useAccountStore } from "@/app/store/accountStore";
import { Card, CardBody, CardHeader, Spinner } from "@/app/components/ui";

/** Lightweight inline SVG line chart for a numeric series. */
function LineChart({
	series,
	color = "#81b64c",
	height = 120,
}: {
	series: { x: string; y: number | null }[];
	color?: string;
	height?: number;
}) {
	const points = series.filter((p) => p.y !== null) as { x: string; y: number }[];
	if (points.length < 2) {
		return (
			<p className="py-8 text-center text-xs text-neutral-400">
				Not enough data yet — sync games and analyze a few first.
			</p>
		);
	}
	const ys = points.map((p) => p.y);
	const min = Math.min(...ys);
	const max = Math.max(...ys);
	const range = max - min || 1;
	const y = (v: number) => height - 8 - ((v - min) / range) * (height - 16);
	const x = (i: number) => (i / (points.length - 1)) * 100;

	const path = points.map((p, i) => `${i === 0 ? "M" : "L"} ${x(i)} ${y(p.y)}`).join(" ");

	return (
		<svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="w-full" role="img" aria-label="Trend chart">
			<path d={path} fill="none" stroke={color} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
			<circle cx={x(points.length - 1)} cy={y(points[points.length - 1].y)} r="2" fill={color} />
		</svg>
	);
}

export function ProgressDashboard() {
	const { accounts } = useAccountStore();
	const userId = useAccountStore((s) => s.userId);

	const [snapshots, setSnapshots] = useState<ProgressSnapshot[] | null>(null);
	const [summary, setSummary] = useState<ProgressSummary | null>(null);
	const [loading, setLoading] = useState(false);
	const [loaded, setLoaded] = useState(false);

	const load = async () => {
		setLoading(true);
		const [timeline, sum] = await Promise.all([
			progressApi.timeline(userId),
			progressApi.summary(userId),
		]);
		setSnapshots(timeline ?? []);
		setSummary(sum);
		setLoading(false);
		setLoaded(true);
	};

	useEffect(() => {
		if (!loaded && accounts.length > 0) {
			load();
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [accounts.length, loaded]);

	const ratingSeries = useMemo(
		() =>
			(snapshots ?? []).map((s) => ({ x: s.date, y: s.rating ?? null })),
		[snapshots],
	);
	const accuracySeries = useMemo(
		() => (snapshots ?? []).map((s) => ({ x: s.date, y: s.averageAccuracy ?? null })),
		[snapshots],
	);

	return (
		<div className="space-y-4">
			{accounts.length === 0 ? (
				<Card>
					<CardBody>
						<p className="text-sm text-neutral-500 dark:text-neutral-400">
							Connect a platform account in{" "}
							<Link href="/settings" className="font-semibold text-[#5d8c33] hover:underline dark:text-[#a3d977]">
								Settings
							</Link>{" "}
							to start tracking progress.
						</p>
					</CardBody>
				</Card>
			) : (
				<>
					<div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
						<Card>
							<CardBody className="text-center">
								<p className="text-xs font-bold uppercase text-neutral-400">Games (30d)</p>
								<p className="text-3xl font-extrabold text-neutral-900 dark:text-neutral-50">
									{summary?.gamesPlayed ?? "—"}
								</p>
							</CardBody>
						</Card>
						<Card>
							<CardBody className="text-center">
								<p className="text-xs font-bold uppercase text-neutral-400">Avg accuracy</p>
								<p className="text-3xl font-extrabold text-[#5d8c33] dark:text-[#a3d977]">
									{summary?.averageAccuracy != null
										? `${summary.averageAccuracy.toFixed(1)}%`
										: "—"}
								</p>
							</CardBody>
						</Card>
						<Card>
							<CardBody className="text-center">
								<p className="text-xs font-bold uppercase text-neutral-400">Win rate</p>
								<p className="text-3xl font-extrabold text-neutral-900 dark:text-neutral-50">
									{summary?.winRate != null ? `${(summary.winRate * 100).toFixed(0)}%` : "—"}
								</p>
							</CardBody>
						</Card>
					</div>

					<Card>
						<CardHeader>Rating trend</CardHeader>
						<CardBody>
							{loading && !snapshots ? (
								<Spinner label="Loading progress" />
							) : (
								<LineChart series={ratingSeries} />
							)}
						</CardBody>
					</Card>

					<Card>
						<CardHeader>Accuracy trend</CardHeader>
						<CardBody>
							<LineChart series={accuracySeries} color="#3b82f6" />
						</CardBody>
					</Card>

					{loaded && snapshots && snapshots.length === 0 && (
						<p className="text-xs text-neutral-400">
							No snapshots yet — the backend builds them once games are synced and analyzed (backend M4).
						</p>
					)}
				</>
			)}
		</div>
	);
}

export default ProgressDashboard;
