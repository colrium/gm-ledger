"use client";

import React, { useLayoutEffect, useRef, useState } from "react";

export interface TabItem {
	id: string;
	label: string;
	content: React.ReactNode;
}

/**
 * Index tabs (DESIGN.md signature move 6): underline tabs with a 2px accent
 * bar that slides between items. No pill tabs, no segmented gloss. The bar
 * travels on transform and width only, so it never costs layout per frame.
 */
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
	const listRef = useRef<HTMLDivElement>(null);
	const [bar, setBar] = useState<{ left: number; width: number } | null>(null);

	useLayoutEffect(() => {
		const measure = () => {
			const list = listRef.current;
			const active = list?.querySelector<HTMLElement>(
				`[data-tab-id="${activeId}"]`,
			);
			if (!list || !active) return;
			setBar({ left: active.offsetLeft, width: active.offsetWidth });
		};
		measure();
		window.addEventListener("resize", measure);
		return () => window.removeEventListener("resize", measure);
	}, [activeId, tabs]);

	return (
		<div className={className}>
			<div
				ref={listRef}
				role="tablist"
				aria-label="Sections"
				className="relative flex gap-1 overflow-x-auto border-b border-seam [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
			>
				{tabs.map((tab) => {
					const active = tab.id === activeId;
					return (
						<button
							key={tab.id}
							type="button"
							role="tab"
							aria-selected={active}
							data-tab-id={tab.id}
							onClick={() => onChange(tab.id)}
							className={`px-3 py-2 text-sm font-medium transition-colors duration-[var(--duration-fast)] ${
								active
									? "text-ink"
									: "text-dim hover:text-muted"
							}`}
						>
							{tab.label}
						</button>
					);
				})}
				{bar && (
					<span
						aria-hidden="true"
						className="absolute -bottom-px left-0 h-0.5 bg-accent transition-[transform,width] duration-[var(--duration-slow)] [transition-timing-function:var(--ease-spring)]"
						style={{
							width: bar.width,
							transform: `translateX(${bar.left}px)`,
						}}
					/>
				)}
			</div>
			<div role="tabpanel" className="pt-3">
				{tabs.find((t) => t.id === activeId)?.content}
			</div>
		</div>
	);
}

export default Tabs;
