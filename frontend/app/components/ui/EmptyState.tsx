import React from "react";
import { Badge } from "./Badge";

/**
 * EmptyState: what a screen says when it has nothing to show yet. Names the
 * state, says why, and gives the one action that resolves it.
 */
export function EmptyState({
	title,
	body,
	action,
	className = "",
}: {
	title: string;
	body?: string;
	action?: React.ReactNode;
	className?: string;
}) {
	return (
		<div
			className={`flex flex-col items-start gap-2 rounded-[var(--radius-tight)] border border-dashed border-seam px-4 py-6 ${className}`}
		>
			<p className="text-sm font-medium text-ink">{title}</p>
			{body && <p className="max-w-[52ch] text-sm text-muted">{body}</p>}
			{action && <div className="mt-1">{action}</div>}
		</div>
	);
}

/**
 * SampleNotice: the standing label on every synthetic number in this product.
 * Demo data may be shown at full fidelity, never passed off as a real record.
 */
export function SampleNotice({ children }: { children?: React.ReactNode }) {
	return (
		<div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-[var(--radius-tight)] border border-dashed border-seam-strong bg-raised px-3 py-2">
			<Badge tone="inaccuracy">Sample</Badge>
			<p className="text-xs text-muted">
				{children ?? "Synthetic figures shown for layout only: not a real record."}
			</p>
		</div>
	);
}

/** Inline message for success / failure / neutral guidance. */
export function Message({
	kind,
	children,
	className = "",
}: {
	kind: "ok" | "err" | "info";
	children: React.ReactNode;
	className?: string;
}) {
	return (
		<p
			role={kind === "err" ? "alert" : "status"}
			className={`text-xs ${
				kind === "ok"
					? "text-best"
					: kind === "info"
						? "text-muted"
						: "border-l border-danger pl-2 text-danger"
			} ${className}`}
		>
			{children}
		</p>
	);
}

export default EmptyState;
