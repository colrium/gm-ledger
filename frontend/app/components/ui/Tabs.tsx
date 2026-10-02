"use client";

import React from "react";

export interface TabsProps {
	tabs: { id: string; label: string; content: React.ReactNode }[];
	activeId: string;
	onChange: (id: string) => void;
	className?: string;
}

export function Tabs({ tabs, activeId, onChange, className = "" }: TabsProps) {
	return (
		<div className={className}>
			<div
				role="tablist"
				aria-label="Sections"
				className="flex gap-1 border-b border-neutral-200 dark:border-neutral-700"
			>
				{tabs.map((tab) => {
					const active = tab.id === activeId;
					return (
						<button
							key={tab.id}
							role="tab"
							aria-selected={active}
							onClick={() => onChange(tab.id)}
							className={`rounded-t px-3 py-2 text-sm font-semibold transition-colors ${
								active
									? "border-b-2 border-[#81b64c] text-neutral-900 dark:text-neutral-100"
									: "text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-300"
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
