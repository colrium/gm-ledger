"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button, Panel, PanelBody, PanelHeader, Spinner } from "@/app/components/ui";
import { reviewApi } from "@/app/lib/reviewApi";

/**
 * The dashboard's "N due today" line. It reads the same due endpoint as the
 * trainer (with a page size of one) so the number and the queue cannot drift.
 * A signed-out or offline visitor sees an honest prompt, never a count.
 */
export function ReviewDueCard() {
	const [due, setDue] = useState<number | null>(null);
	const [state, setState] = useState<"loading" | "ready" | "signed-out" | "error">(
		"loading",
	);

	useEffect(() => {
		let cancelled = false;
		reviewApi
			.due(1)
			.then((queue) => {
				if (cancelled) return;
				setDue(queue.total);
				setState("ready");
			})
			.catch((err: unknown) => {
				if (cancelled) return;
				setState(
					err instanceof Error && err.message.startsWith("Sign in")
						? "signed-out"
						: "error",
				);
			});
		return () => {
			cancelled = true;
		};
	}, []);

	return (
		<Panel>
			<PanelHeader
				action={
					<Link href="/review">
						<span className="text-xs font-medium text-accent hover:underline">
							Open review
						</span>
					</Link>
				}
			>
				Review queue
			</PanelHeader>
			<PanelBody className="flex flex-wrap items-center gap-3">
				{state === "loading" && (
					<span className="flex items-center gap-2 text-xs text-dim">
						<Spinner size="sm" label="Loading review count" />
						Checking the queue…
					</span>
				)}
				{state === "ready" && (
					<>
						<p className="text-sm text-ink">
							<span className="font-mono text-lg font-semibold">{due}</span>{" "}
							{due === 1 ? "card" : "cards"} due today.
						</p>
						<Link href="/review">
							<Button size="sm" variant={due && due > 0 ? "primary" : "secondary"}>
								{due && due > 0 ? "Start review" : "Open review"}
							</Button>
						</Link>
					</>
				)}
				{state === "signed-out" && (
					<p className="text-sm text-muted">
						Sign in from the top bar to review the mistakes in your own games.
					</p>
				)}
				{state === "error" && (
					<p className="text-sm text-muted">
						The review queue is unavailable while the backend is offline.
					</p>
				)}
			</PanelBody>
		</Panel>
	);
}
