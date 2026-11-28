import React from "react";

/**
 * Panel — the one container in this product. Flat ground, a 1px seam, no
 * shadow and no radius large enough to read as a "card". Cards are avoided
 * as page structure; panels hold regions of one surface.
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
		<Tag className={`rounded-[4px] border border-seam bg-panel ${className}`}>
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
			className={`flex items-center justify-between gap-3 border-b border-seam px-4 py-2.5 ${className}`}
		>
			<h3 className="panel-label">{children}</h3>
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
	return <div className={`p-4 ${className}`}>{children}</div>;
}

/** Page heading. No kicker above it — the heading carries its own weight. */
export function PageTitle({
	title,
	description,
	action,
	className = "",
}: {
	title: string;
	description?: string;
	action?: React.ReactNode;
	className?: string;
}) {
	return (
		<div
			className={`flex flex-wrap items-end justify-between gap-x-6 gap-y-3 ${className}`}
		>
			<div className="min-w-0">
				<h1 className="text-xl font-semibold tracking-tight text-ink">
					{title}
				</h1>
				{description && (
					<p className="mt-1 max-w-[70ch] text-sm text-muted">{description}</p>
				)}
			</div>
			{action}
		</div>
	);
}

export default Panel;
