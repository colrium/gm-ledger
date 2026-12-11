import React from "react";
import { LedgerRule } from "./LedgerRule";

/**
 * Panel: the one container in this product. A plate per DESIGN.md: panel
 * ground with the sheen, lift 1 elevation, 10px radius, 20px padding inside
 * through PanelBody. A plate holds rows, not plates.
 */
export function Panel({
	className = "",
	children,
	as: Tag = "section",
}: {
	className?: string;
	children: React.ReactNode;
	as?: "section" | "div" | "aside";
}) {
	return (
		<Tag
			className={`plate rounded-[var(--radius-panel)] ${className}`}
		>
			{children}
		</Tag>
	);
}

/** Panel header: a small tracked cap on its own, with an optional action slot. */
export function PanelHeader({
	children,
	action,
	className = "",
}: {
	children: React.ReactNode;
	action?: React.ReactNode;
	className?: string;
}) {
	return (
		<div
			className={`flex items-center justify-between gap-3 border-b border-seam px-5 py-3 ${className}`}
		>
			<p className="panel-label">{children}</p>
			{action}
		</div>
	);
}

export function PanelBody({
	className = "",
	children,
}: {
	className?: string;
	children: React.ReactNode;
}) {
	return <div className={`p-5 ${className}`}>{children}</div>;
}

/** Page heading. No kicker above it: the heading carries its own weight. */
export function PageTitle({
	title,
	description,
	meta,
	action,
	className = "",
}: {
	title: string;
	description?: string;
	/** Mono line beside the title area, for dates and counts. */
	meta?: string;
	action?: React.ReactNode;
	className?: string;
}) {
	return (
		<div className={className}>
			<div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
				<div className="min-w-0">
					<div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
						<h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">
							{title}
						</h1>
						{meta && (
							<span className="font-mono text-[13px] text-muted">{meta}</span>
						)}
					</div>
					{description && (
						<p className="mt-1 max-w-[70ch] text-sm text-muted">{description}</p>
					)}
				</div>
				{action}
			</div>
			<LedgerRule className="mt-3" />
		</div>
	);
}

export default Panel;
