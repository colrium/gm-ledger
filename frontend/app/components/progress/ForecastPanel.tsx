"use client";

import { useEffect, useState } from "react";
import {
	Button,
	Gauge,
	Message,
	Panel,
	PanelBody,
	PanelHeader,
	Sparkline,
	Spinner,
} from "@/app/components/ui";
import { insightsApi, type RatingForecast } from "@/app/lib/insightsApi";
import { useAccountStore } from "@/app/store/accountStore";

const TARGETS = [1200, 1400, 1600, 1800];

/**
 * "Road to 1400": the trend the server measured, and the date it projects.
 * A flat or short trend shows the reason instead of an invented date.
 */
export function ForecastPanel({ refreshToken = 0 }: { refreshToken?: number }) {
	const userId = useAccountStore((s) => s.userId);
	const [target, setTarget] = useState(1400);
	const [report, setReport] = useState<RatingForecast | null>(null);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		if (!userId) return;
		let active = true;
		insightsApi
			.forecast(userId, target)
			.then((payload) => {
				if (!active) return;
				setReport(payload);
				setError(null);
			})
			.catch(() => {
				if (active) setError("The forecast could not be read.");
			})
		return () => {
			active = false;
		};
	}, [userId, target, refreshToken]);

	const loading = !report && !error;

	const start = report?.current ?? null;
	const progress =
		start !== null && report ? Math.min(100, Math.max(0, (start / target) * 100)) : 0;
	const dateLabel = report?.projectedDate
		? new Date(`${report.projectedDate}T12:00:00Z`).toLocaleDateString("en-GB", {
				day: "numeric",
				month: "short",
				year: "numeric",
			})
		: null;

	return (
		<Panel>
			<PanelHeader
				action={
					<div className="flex gap-1" role="group" aria-label="Target rating">
						{TARGETS.map((value) => (
							<Button
								key={value}
								size="sm"
								variant={value === target ? "primary" : "ghost"}
								onClick={() => setTarget(value)}
							>
								{value}
							</Button>
						))}
					</div>
				}
			>
				Road to {target}
			</PanelHeader>
			<PanelBody className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
				{!userId ? (
					<Message kind="info">Sign in to project your rating.</Message>
				) : loading && !report ? (
					<span className="flex items-center gap-2 text-xs text-dim">
						<Spinner size="sm" label="Reading rating trend" />
						Reading your snapshots…
					</span>
				) : error ? (
					<Message kind="err">{error}</Message>
				) : !report ? null : (
					<>
						<Gauge
							value={progress}
							label={`Latest rating ${start ?? "unknown"} of target ${target}`}
							caption={start !== null ? `${start} now` : "No rating yet"}
						/>
						<div className="flex min-w-0 flex-col gap-3">
							<div>
								<p className="text-sm text-ink">
									{report.daysToTarget !== null && dateLabel
										? `${report.daysToTarget} days at the current trend, around ${dateLabel}.`
										: (report.reason ?? "No projection yet.")}
								</p>
								<p className="mt-1 text-xs text-muted">
									{report.slopePerWeek > 0
										? `+${report.slopePerWeek} rating per week`
										: `${report.slopePerWeek} rating per week`}
									{report.fit < 0.4 && report.fit > 0 ? " · trend fit is low" : ""}
								</p>
							</div>
							{report.points.length > 1 && (
								<Sparkline
									values={report.points.map((point) => point.rating)}
									label="Rating trend"
								/>
							)}
						</div>
					</>
				)}
				<p className="text-[11px] leading-relaxed text-dim sm:col-span-2">
					A straight line through your stored rating readings. Training more
					or less will change it; it is not a promise.
				</p>
			</PanelBody>
		</Panel>
	);
}

export default ForecastPanel;
