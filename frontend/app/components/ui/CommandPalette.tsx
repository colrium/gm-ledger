"use client";

import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import { mdiMagnify } from "@mdi/js";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Kbd } from "./Kbd";

export interface PaletteItem {
	href: string;
	label: string;
	icon: string;
}

/**
 * ⌘K / Ctrl+K opens a filtered route list. Arrow keys move, Enter opens,
 * Escape closes. The palette only navigates: it runs no query and adds no
 * second search source.
 */
export function CommandPalette({ items }: { items: PaletteItem[] }) {
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	const [active, setActive] = useState(0);
	const input = useRef<HTMLInputElement>(null);
	const router = useRouter();

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			const trigger =
				(event.key === "k" || event.key === "K") &&
				(event.metaKey || event.ctrlKey);
			if (trigger) {
				event.preventDefault();
				setOpen((current) => !current);
				return;
			}
			if (event.key === "Escape" && open) {
				setOpen(false);
				setQuery("");
				setActive(0);
			}
		};
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, [open]);

	useEffect(() => {
		if (open) input.current?.focus();
	}, [open]);

	const close = () => {
		setOpen(false);
		setQuery("");
		setActive(0);
	};

	const results = useMemo(() => {
		const q = query.trim().toLowerCase();
		if (!q) return items;
		return items.filter(
			(item) =>
				item.label.toLowerCase().includes(q) ||
				item.href.toLowerCase().includes(q),
		);
	}, [items, query]);

	if (!open) return null;

	const go = (href: string) => {
		close();
		router.push(href);
	};

	return (
		<div className="fixed inset-0 z-[70] flex items-start justify-center px-4 pt-[12vh]">
			<button
				type="button"
				aria-label="Close command palette"
				className="absolute inset-0"
				style={{
					background:
						"rgb(0 0 0 / 0.6)",
				}}
				onClick={close}
			/>
			<div
				role="dialog"
				aria-modal="true"
				aria-label="Command palette"
				className="float-in plate relative w-full max-w-md overflow-hidden rounded-[var(--radius-panel)] border-seam-strong bg-panel shadow-[var(--float)]"
			>
				<div className="flex items-center gap-2 border-b border-seam px-3">
					<Icon path={mdiMagnify} size="1rem" className="shrink-0 text-dim" />
					<input
						ref={input}
						value={query}
						onChange={(event) => {
							setQuery(event.target.value);
							setActive(0);
						}}
						onKeyDown={(event) => {
							if (event.key === "ArrowDown") {
								event.preventDefault();
								setActive((index) => Math.min(index + 1, results.length - 1));
							} else if (event.key === "ArrowUp") {
								event.preventDefault();
								setActive((index) => Math.max(index - 1, 0));
							} else if (event.key === "Enter" && results[active]) {
								event.preventDefault();
								go(results[active].href);
							}
						}}
						placeholder="Go to a page"
						aria-label="Search pages"
						className="h-11 w-full bg-transparent text-sm text-ink outline-none placeholder:text-dim"
					/>
					<Kbd>esc</Kbd>
				</div>
				<ul className="max-h-80 overflow-y-auto p-1.5" role="listbox" aria-label="Pages">
					{results.map((item, index) => (
						<li key={item.href}>
							<button
								type="button"
								role="option"
								aria-selected={index === active}
								onMouseEnter={() => setActive(index)}
								onClick={() => go(item.href)}
								className={`flex w-full items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 py-2 text-left text-sm ${
									index === active
										? "bg-raised text-ink"
										: "text-muted hover:bg-raised/60 hover:text-ink"
								}`}
							>
								<Icon path={item.icon} size="0.9375rem" className="shrink-0 text-dim" />
								{item.label}
								<span className="ml-auto font-mono text-[10px] text-dim">
									{item.href}
								</span>
							</button>
						</li>
					))}
					{results.length === 0 && (
						<li className="px-2.5 py-3 text-xs text-dim">No page matches.</li>
					)}
				</ul>
			</div>
		</div>
	);
}

export default CommandPalette;
