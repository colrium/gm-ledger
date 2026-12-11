"use client";

import React, { useEffect } from "react";
import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import { mdiClose } from "@mdi/js";

export interface ModalProps {
	open: boolean;
	title: string;
	onClose: () => void;
	children: React.ReactNode;
	footer?: React.ReactNode;
}

export function Modal({ open, title, onClose, children, footer }: ModalProps) {
	const dialogRef = React.useRef<HTMLDivElement>(null);
	const wasOpenRef = React.useRef(false);
	useEffect(() => {
		if (!open) {
			wasOpenRef.current = false;
			return;
		}
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") onClose();
		};
		window.addEventListener("keydown", onKey);
		// Move focus into the dialog once, when it opens. Re-running on every
		// render would steal keystrokes from the field being typed into.
		if (!wasOpenRef.current) {
			wasOpenRef.current = true;
			dialogRef.current
				?.querySelector<HTMLElement>("button, input, [href], [tabindex]")
				?.focus();
		}
		return () => window.removeEventListener("keydown", onKey);
	}, [open, onClose]);

	if (!open) return null;

	return (
		<div
			className="fixed inset-0 z-50 flex items-center justify-center p-4"
			style={{
				background:
					"rgb(0 0 0 / 0.6)",
			}}
			onClick={onClose}
			role="presentation"
		>
			<div
				ref={dialogRef}
				role="dialog"
				aria-modal="true"
				aria-label={title}
				className="float-in plate w-full max-w-md rounded-[var(--radius-surface)] border-seam-strong bg-panel shadow-[var(--float)]"
				onClick={(e) => e.stopPropagation()}
			>
				<div className="flex items-center justify-between border-b border-seam px-4 py-3">
					<h2 className="text-sm font-semibold text-ink">{title}</h2>
					<button
						type="button"
						onClick={onClose}
						aria-label="Close"
						className="-mr-1 rounded-[var(--radius-tight)] p-1 text-dim transition-colors hover:bg-raised hover:text-ink"
					>
						<Icon path={mdiClose} size="1.125rem" className="shrink-0" />
					</button>
				</div>
				<div className="px-4 py-4 text-sm text-muted">{children}</div>
				{footer && (
					<div className="flex justify-end gap-2 border-t border-seam px-4 py-3">
						{footer}
					</div>
				)}
			</div>
		</div>
	);
}

export default Modal;
