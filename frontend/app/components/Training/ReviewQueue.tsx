"use client";

import { useEffect, useState } from "react";
import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import { mdiRefresh } from "@mdi/js";
import {
	Badge,
	Button,
	Message,
	Panel,
	PanelBody,
	PanelHeader,
	Spinner,
} from "@/app/components/ui";
import {
	TrainingApiError,
	trainingApi,
	type ReviewQueue as ReviewQueueResponse,
	type ReviewQueueItem,
	type TrainingColor,
} from "@/app/lib/trainingApi";

const colourName = (color: TrainingColor) =>
	color === "w" ? "White" : "Black";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Absolute return date, fixed to en-GB so it reads the same everywhere. */
const returnDate = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	year: "numeric",
});

/**
 * When a line fell due, from the server's ISO string. A null date means the
 * line was trained before the schedule existed, never "due today".
 */
export function dueLabel(dueAt: string | null, now = Date.now()): string {
	if (!dueAt) return "never reviewed";
	const due = new Date(dueAt).getTime();
	if (!Number.isFinite(due)) return "never reviewed";
	const elapsed = now - due;
	const days = Math.floor(elapsed / DAY_MS);
	if (days >= 1) return `due ${days} ${days === 1 ? "day" : "days"} ago`;
	const hours = Math.floor(elapsed / HOUR_MS);
	if (hours >= 1) {
		return `due ${hours} ${hours === 1 ? "hour" : "hours"} ago`;
	}
	return "due just now";
}

function formatReturn(iso: string): string | null {
	const time = Date.parse(iso);
	return Number.isFinite(time) ? returnDate.format(new Date(time)) : null;
}

/**
 * Due lines from the server's schedule. The client never computes a due date
 * or an interval: it renders what the queue returns and starts the line in
 * the colour it was practised as.
 */
export function ReviewQueue({
	onStart,
	onQueue,
	refreshKey = 0,
}: {
	onStart: (item: ReviewQueueItem) => void;
	/** Every successful read, so the trainer knows what is still due. */
	onQueue?: (queue: ReviewQueueResponse) => void;
	/** Bumped after a review to read the schedule again. */
	refreshKey?: number;
}) {
	const [queue, setQueue] = useState<ReviewQueueResponse | null>(null);
	const [status, setStatus] = useState<"loading" | "ready" | "error">(
		"loading",
	);
	const [error, setError] = useState<string | null>(null);
	/** Bumped by Retry to re-run the load. */
	const [reloadKey, setReloadKey] = useState(0);

	useEffect(() => {
		let cancelled = false;
		trainingApi
			.queue()
			.then((next) => {
				if (cancelled) return;
				setQueue(next);
				setStatus("ready");
				onQueue?.(next);
			})
			.catch((err) => {
				if (cancelled) return;
				setQueue(null);
				setError(
					err instanceof TrainingApiError
						? err.message
						: "Could not load the review queue. Is the backend running?",
				);
				setStatus("error");
			});
		return () => {
			cancelled = true;
		};
	}, [reloadKey, refreshKey, onQueue]);

	const retry = () => {
		setStatus("loading");
		setError(null);
		setReloadKey((key) => key + 1);
	};

	const items = queue?.items ?? [];
	const due = queue?.due ?? 0;
	const returns = queue?.nextDueAt ? formatReturn(queue.nextDueAt) : null;

	return (
		<Panel>
			<PanelHeader
								action={
					status === "ready" && due > 0 ? (
						<Badge tone="accent">
							{due} {due === 1 ? "line" : "lines"} due
						</Badge>
					) : undefined
				}
			>
				Review queue
			</PanelHeader>
			<PanelBody className="flex flex-col gap-2">
				{status === "loading" ? (
					<span className="flex items-center gap-2 text-xs text-dim">
						<Spinner size="sm" label="Loading the review queue" />
						Checking your practised lines…
					</span>
				) : status === "error" ? (
					<div className="flex flex-wrap items-center gap-2">
						<Message kind="err">{error}</Message>
						<Button size="sm" onClick={retry}>
							<Icon path={mdiRefresh} size="0.875rem" className="shrink-0" />
							Retry
						</Button>
					</div>
				) : items.length === 0 ? (
					<div className="flex flex-col gap-1">
						<p className="text-sm text-ink">Nothing due.</p>
						<p className="text-xs text-muted">
							{returns
								? `The next line returns ${returns}.`
								: "Train a line and it will come back here when it is due."}
						</p>
					</div>
				) : (
					<>
						<p className="text-[11px] text-dim">
							White and Black reviews are listed together; starting one
							loads it in the colour you practised.
							{due > items.length
								? ` Showing ${items.length} of ${due}.`
								: ""}
						</p>
						<ul className="divide-y divide-seam border-t border-seam">
							{items.map((item) => (
								<li key={`${item.id}:${item.color}`}>
									<button
										type="button"
										onClick={() => onStart(item)}
										aria-label={`Start ${item.name} as ${colourName(item.color)}`}
										className="flex w-full items-center justify-between gap-3 py-2 text-left transition-colors hover:bg-raised focus-visible:bg-raised focus-visible:outline-none"
									>
										<span className="min-w-0">
											<span className="block truncate text-xs text-ink">
												{item.eco ? (
													<span className="mr-1.5 font-mono text-[11px] text-dim">
														{item.eco}
													</span>
												) : null}
												{item.name}
											</span>
											<span className="mt-0.5 block text-[11px] text-dim">
												{colourName(item.color)} · {dueLabel(item.dueAt)}
											</span>
										</span>
										<span className="shrink-0 font-mono text-[11px] text-dim">
											{item.yourMoves} of your moves
										</span>
									</button>
								</li>
							))}
						</ul>
					</>
				)}
			</PanelBody>
		</Panel>
	);
}

export default ReviewQueue;
