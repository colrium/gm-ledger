"use client";

import React from "react";

export interface TabItem {
	id: string;
	label: string;
	content: React.ReactNode;
}

export function Tabs({
	tabs,
	activeId,
	onChange,
	className = "",
}: {
	tabs: TabItem[];
	activeId: string;
	onChange: (id: string) => void;
	className?: string;
}) {
	return (
		<div className={className}>
			<div
				role="tablist"
				aria-label="Sections"
				className="flex gap-1 border-b border-seam"
			>
				{tabs.map((tab) => {
					const active = tab.id === activeId;
					return (
						<button
							key={tab.id}
							role="tab"
							aria-selected={active}
							onClick={() => onChange(tab.id)}
							className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
								active
									? "border-accent text-ink"
									: "border-transparent text-dim hover:text-muted"
							}`}
						>
							{tab.label}
						</button>
					);
				})}
			</div>
			<div role="tabpanel" className="pt-3">
				{tabs.find((t) => t.id === activeId)?.content}
			</div>
		</div>
	);
}

export default Tabs;
