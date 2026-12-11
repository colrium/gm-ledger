"use client";

import React, { useEffect, useRef } from "react";
import { mdiChevronDown } from "@mdi/js";
import { UiIcon } from "./UiIcon";

export interface DropdownMenuItem {
	label: string;
	icon?: string;
	danger?: boolean;
	disabled?: boolean;
	onSelect: () => void;
}

/**
 * Popover and dropdown menu on the float elevation: 10px radius, 8px inner
 * padding, scale in from 0.98. Escape and an outside click close both.
 */
export function Popover({
	open,
	onClose,
	trigger,
	children,
	align = "start",
}: {
	open: boolean;
	onClose: () => void;
	trigger: React.ReactNode;
	children: React.ReactNode;
	align?: "start" | "end";
}) {
	const ref = useRef<HTMLSpanElement>(null);

	useEffect(() => {
		if (!open) return;
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") onClose();
		};
		const onPointer = (event: PointerEvent) => {
			if (!ref.current?.contains(event.target as Node)) onClose();
		};
		document.addEventListener("keydown", onKey);
		document.addEventListener("pointerdown", onPointer);
		return () => {
			document.removeEventListener("keydown", onKey);
			document.removeEventListener("pointerdown", onPointer);
		};
	}, [open, onClose]);

	return (
		<span ref={ref} className="relative inline-flex">
			{trigger}
			{open && (
				<span
					role="dialog"
					className={`float-in plate absolute top-full z-40 mt-2 block min-w-52 rounded-[var(--radius-panel)] border-seam-strong bg-panel p-2 shadow-[var(--float)] ${
						align === "end" ? "right-0" : "left-0"
					}`}
				>
					{children}
				</span>
			)}
		</span>
	);
}

export function DropdownMenu({
	label,
	items,
	align = "end",
}: {
	label: string;
	items: DropdownMenuItem[];
	align?: "start" | "end";
}) {
	const [open, setOpen] = React.useState(false);
	return (
		<Popover
			open={open}
			onClose={() => setOpen(false)}
			align={align}
			trigger={
				<button
					type="button"
					aria-haspopup="menu"
					aria-expanded={open}
					onClick={() => setOpen((current) => !current)}
					className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-control)] border border-seam bg-raised px-3 text-[13px] font-medium text-ink shadow-[var(--lift-1)] transition-colors hover:border-seam-strong"
				>
					{label}
					<UiIcon path={mdiChevronDown} size="1rem" className="text-dim" />
				</button>
			}
		>
			<span role="menu" className="block">
				{items.map((item) => (
					<button
						key={item.label}
						type="button"
						role="menuitem"
						disabled={item.disabled}
						onClick={() => {
							setOpen(false);
							item.onSelect();
						}}
						className={`flex w-full items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 py-2 text-left text-sm transition-colors disabled:opacity-45 ${
							item.danger
								? "text-danger hover:bg-danger/10"
								: "text-muted hover:bg-raised hover:text-ink"
						}`}
					>
						{item.icon && (
							<UiIcon path={item.icon} size="1rem" className="text-dim" />
						)}
						{item.label}
					</button>
				))}
			</span>
		</Popover>
	);
}

export default Popover;
