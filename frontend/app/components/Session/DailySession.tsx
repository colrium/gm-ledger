"use client";

import Icon from "@mdi/react";
import { mdiCheckboxBlankOutline, mdiCheckboxMarked } from "@mdi/js";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
	ActivityHeatmap,
	Badge,
	Button,
	Message,
	MetricCard,
	Panel,
	PanelBody,
	PanelHeader,
	Spinner,
} from "@/app/components/ui";
import {
	insightsApi,
	type ActivityReport,
	type DailySession,
} from "@/app/lib/insightsApi";
import { useAccountStore } from "@/app/store/accountStore";

const pad = (value: number) => String(value).padStart(2, "0");

/**
 * One timed session that mixes what is actually due: review cards, a book
 * line, a puzzle and an endgame. The server supplies the plan; the timer and
 * the tick list are local to this visit, so nothing claims progress that was
 * not made.
 */
export function DailySessionRunner() {
	const [plan, setPlan] = useState<DailySession | null>(null);
	const [activity, setActivity] = useState<ActivityReport | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [remaining, setRemaining] = useState(0);
	const [running, setRunning] = useState(false);
	const [done, setDone] = useState<Set<string>>(new Set());

	const userId = useAccountStore((s) => s.userId);

	useEffect(() => {
		let active = true;
		insightsApi
			.session()
			.then((session) => {
				if (!active) return;
				setPlan(session);
				setRemaining(session.budgetMinutes * 60);
			})
			.catch((err: Error) => {
				if (active) setError(err.message);
			});
		return () => {
			active = false;
		};
	}, []);

	useEffect(() => {
		if (!userId) return;
		let active = true;
		insightsApi
			.activity(userId)
			.then((payload) => {
				if (active) setActivity(payload);
			})
			.catch(() => {
				/* the heatmap simply stays empty */
			});
		return () => {
			active = false;
		};
	}, [userId]);

	useEffect(() => {
		if (!running || remaining <= 0) return;
		const timer = setInterval(() => {
			setRemaining((value) => {
				if (value <= 1) {
					setRunning(false);
					return 0;
				}
				return value - 1;
			});
		}, 1000);
		return () => clearInterval(timer);
	}, [running, remaining]);

	const toggle = (kind: string) => {
		setDone((current) => {
			const next = new Set(current);
			if (next.has(kind)) next.delete(kind);
			else next.add(kind);
			return next;
		});
	};

	return (
		<div className="flex w-full flex-col gap-5">
			<div className="grid gap-3 sm:grid-cols-3">
				<MetricCard
					label="Session clock"
					value={`${pad(Math.floor(remaining / 60))}:${pad(remaining % 60)}`}
					tone={remaining === 0 ? "good" : "accent"}
					hint={
						remaining === 0
							? "Time is up. Anything you still owe carries to tomorrow."
							: running
								? "Running. Work through the list."
								: "Paused. Start when you are ready."
					}
				/>
				<MetricCard
					label="Streak"
					value={activity?.streak ?? 0}
					unit="days"
					hint={
						activity
							? `Longest ${activity.longest} days, ${activity.total} actions stored.`
							: "Reading your activity…"
					}
				/>
				<MetricCard
					label="Due now"
					value={plan ? plan.items.length : "—"}
					unit="items"
					hint={
						plan
							? `${plan.reviewDue} review card${plan.reviewDue === 1 ? "" : "s"}, ${plan.bookDue} book line${plan.bookDue === 1 ? "" : "s"} due.`
							: "Reading today's plan…"
					}
				/>
			</div>

			<div className="flex flex-wrap items-center gap-2">
				<Button
					variant="primary"
					onClick={() => setRunning((value) => !value)}
					disabled={!plan || remaining === 0}
				>
					{running ? "Pause" : remaining === 0 ? "Session over" : "Start session"}
				</Button>
				<Button
					onClick={() => {
						setRunning(false);
						setRemaining((plan?.budgetMinutes ?? 10) * 60);
						setDone(new Set());
					}}
					disabled={!plan}
				>
					Reset
				</Button>
				<span className="text-xs text-dim">
					{plan ? `Budget ${plan.budgetMinutes} minutes` : ""}
				</span>
			</div>

			<Panel>
				<PanelHeader
					action={
						plan ? <Badge tone="accent">{plan.day}</Badge> : undefined
					}
				>
					Today&apos;s session
				</PanelHeader>
				<PanelBody className="flex flex-col gap-2">
					{error && (
						<Message kind="err">
							{error} Start the backend and reload to try again.
						</Message>
					)}
					{!plan && !error && (
						<span className="flex items-center gap-2 text-xs text-dim">
							<Spinner size="sm" label="Loading session" />
							Reading what is due…
						</span>
					)}
					{plan?.items.length === 0 && (
						<div className="flex flex-col gap-2">
							<Message kind="info">
								Nothing is due. Play or analyse a game to feed tomorrow.
							</Message>
							<Link href="/library" className="text-xs text-accent hover:underline">
								Open the library
							</Link>
						</div>
					)}
					{plan?.items.map((item) => {
						const checked = done.has(item.kind);
						return (
							<div
								key={item.kind}
								className="flex items-start gap-3 border-b border-seam py-2 last:border-b-0"
							>
								<button
									type="button"
									onClick={() => toggle(item.kind)}
									aria-pressed={checked}
									aria-label={`${checked ? "Unmark" : "Mark"} ${item.title} done`}
									className="mt-0.5 text-muted hover:text-accent"
								>
									<Icon
										path={checked ? mdiCheckboxMarked : mdiCheckboxBlankOutline}
										size="1.125rem"
										className="shrink-0"
									/>
								</button>
								<div className="min-w-0 flex-1">
									<p className={`text-sm ${checked ? "text-dim line-through" : "text-ink"}`}>
										{item.title}
									</p>
									<p className="text-[11px] text-muted">{item.detail}</p>
								</div>
								<Link
									href={item.href}
									className="shrink-0 self-center text-xs text-accent hover:underline"
								>
									Open
								</Link>
							</div>
						);
					})}
				</PanelBody>
			</Panel>

			<Panel>
				<PanelHeader>Streak</PanelHeader>
				<PanelBody>
					{activity ? (
						<ActivityHeatmap
							days={activity.days.map((day) => ({
								date: day.date,
								total: day.total,
							}))}
							label="Training activity"
						/>
					) : (
						<span className="flex items-center gap-2 text-xs text-dim">
							<Spinner size="sm" label="Loading activity" />
							Reading your activity…
						</span>
					)}
				</PanelBody>
			</Panel>
		</div>
	);
}

export default DailySessionRunner;
