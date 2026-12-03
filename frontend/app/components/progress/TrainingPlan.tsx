"use client";

import Link from "next/link";
import type { DashboardReport } from "@/app/lib/progressApi";
import { useDashboardReport } from "@/app/hooks/useDashboardReport";
import { Panel, PanelBody, PanelHeader, Spinner } from "@/app/components/ui";

const KIND_LABELS: Record<string, string> = {
	review: "Review",
	focus: "Focus",
	analyze: "Analyse",
};

/**
 * Today's plan, as the backend composed it: one row per item, each a working
 * link. Shared by `/` and `/progress` so both surfaces show the same plan.
 */
export function TrainingPlanPanel({
	plan,
}: {
	plan: DashboardReport["plan"];
}) {
	return (
		<Panel>
			<PanelHeader
				action={
					<span className="font-mono text-[10px] text-dim">{plan.day}</span>
				}
			>
				Today&apos;s training plan
			</PanelHeader>
			<PanelBody className="px-0 py-0">
				<ul className="divide-y divide-seam">
					{plan.items.map((item) => (
						<li key={`${item.kind}-${item.href}`}>
							<Link
								href={item.href}
								className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-raised/60"
							>
								<span className="mt-0.5 w-14 shrink-0 font-mono text-[10px] uppercase tracking-wider text-dim">
									{KIND_LABELS[item.kind] ?? item.kind}
								</span>
								<span className="min-w-0">
									<span className="block text-sm font-medium text-ink">
										{item.title}
									</span>
									<span className="mt-0.5 block max-w-[70ch] text-xs text-muted">
										{item.detail}
									</span>
								</span>
								<span className="ml-auto shrink-0 text-xs text-accent">Open</span>
							</Link>
						</li>
					))}
				</ul>
			</PanelBody>
		</Panel>
	);
}

/**
 * The home dashboard shows the plan alone, because a returning player starts
 * there. Signed out it renders nothing: the setup steps carry that visitor.
 */
export function TodayTrainingPlan() {
	const { userId, report, failed } = useDashboardReport();

	if (!userId) return null;
	if (!report) {
		return (
			<Panel>
				<PanelHeader>Today&apos;s training plan</PanelHeader>
				<PanelBody>
					{failed ? (
						<p className="text-sm text-muted">
							Today&apos;s plan is unavailable while the backend is offline.
						</p>
					) : (
						<span className="flex items-center gap-2 text-xs text-dim">
							<Spinner size="sm" label="Loading today's training plan" />
							Reading your archive…
						</span>
					)}
				</PanelBody>
			</Panel>
		);
	}
	return <TrainingPlanPanel plan={report.plan} />;
}
