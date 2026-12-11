"use client";

import { useEffect, useState } from "react";
import { ChartFrame, Message, Panel, PanelBody, Spinner } from "@/app/components/ui";
import { insightsApi, type CalibrationReport } from "@/app/lib/insightsApi";
import { useAccountStore } from "@/app/store/accountStore";

/**
 * Stated confidence against the measured solve rate. Each row is a bucket,
 * so an over-confident band is visible without a chart library. The server
 * computes the buckets; this component only draws them.
 */
export function CalibrationPanel({ refreshToken = 0 }: { refreshToken?: number }) {
	const userId = useAccountStore((s) => s.userId);
	const [report, setReport] = useState<CalibrationReport | null>(null);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		if (!userId) return;
		let active = true;
		insightsApi
			.calibration()
			.then((payload) => {
				if (active) {
					setReport(payload);
					setError(null);
				}
			})
			.catch(() => {
				if (active) setError("Calibration could not be read.");
			});
		return () => {
			active = false;
		};
	}, [userId, refreshToken]);

	const rows = report?.buckets.filter((bucket) => bucket.sessions > 0) ?? [];

	return (
		<Panel>
			<PanelBody>
				<ChartFrame
					title="Confidence calibration"
					controls={
						report?.brier !== null && report?.brier !== undefined ? (
							<span className="font-mono text-[11px] tabular-nums text-dim">
								Brier {report.brier.toFixed(2)}
							</span>
						) : undefined
					}
					empty={
						report && report.sessions === 0
							? "No stated confidence yet. On /puzzles, pick a confidence before your first move and the curve appears here."
							: undefined
					}
				>
					<div className="flex flex-col gap-3">
				{!userId ? (
					<Message kind="info">
						Sign in to compare your confidence with your results.
					</Message>
				) : error ? (
					<Message kind="err">{error}</Message>
				) : !report ? (
					<span className="flex items-center gap-2 text-xs text-dim">
						<Spinner size="sm" label="Reading calibration" />
						Reading your solves…
					</span>
				) : report.sessions === 0 ? (
					<p className="text-xs leading-relaxed text-muted">
						No stated confidence yet. On `/puzzles`, pick a confidence before
						your first move and the curve appears here.
					</p>
				) : (
					<>
						<p className="text-sm text-ink">{report.summary}</p>
						<div className="flex flex-col gap-2">
							{rows.map((bucket) => (
								<div key={bucket.from} className="flex items-center gap-3">
									<span className="w-14 shrink-0 font-mono text-[11px] tabular-nums text-dim">
										{bucket.from}-{bucket.to}%
									</span>
									<div className="relative h-4 min-w-0 flex-1 rounded-[var(--radius-tight)] bg-raised">
										{/* Stated: a blue bar; actual: a hairline marker. */}
										<div
											className="h-full rounded-[var(--radius-tight)] bg-accent/35"
											style={{ width: `${bucket.stated ?? 0}%` }}
										/>
										<div
											className="absolute inset-y-0 w-0.5 bg-ink"
											style={{ left: `${bucket.actual ?? 0}%` }}
											aria-hidden="true"
										/>
									</div>
									<span className="w-24 shrink-0 text-right font-mono text-[11px] tabular-nums text-muted">
										{bucket.stated}% / {bucket.actual}%
									</span>
								</div>
							))}
						</div>
						<p className="text-[11px] leading-relaxed text-dim">
							Blue bar: what you said. Ink marker: what you solved.{" "}
							{report.sessions} solve{report.sessions === 1 ? "" : "s"} counted.
						</p>
					</>
				)}
					</div>
				</ChartFrame>
			</PanelBody>
		</Panel>
	);
}

export default CalibrationPanel;
