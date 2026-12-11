"use client";

import React, { useEffect } from "react";
import { mdiClose } from "@mdi/js";
import { UiIcon } from "./UiIcon";

/** Right hand sheet on the float elevation, 10px radius, canvas dim. */
export function Drawer({
	open,
	title,
	onClose,
	children,
	footer,
}: {
	open: boolean;
	title: string;
	onClose: () => void;
	children: React.ReactNode;
	footer?: React.ReactNode;
}) {
	useEffect(() => {
		if (!open) return;
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") onClose();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [open, onClose]);

	if (!open) return null;

	return (
		<div
			className="fixed inset-0 z-50"
			style={{
				background: "rgb(0 0 0 / 0.6)",
			}}
			onClick={onClose}
			role="presentation"
		>
			<aside
				role="dialog"
				aria-modal="true"
				aria-label={title}
				className="float-in plate absolute top-0 right-0 flex h-full w-full max-w-sm flex-col border-l border-seam-strong bg-panel shadow-[var(--float)]"
				onClick={(event) => event.stopPropagation()}
			>
				<div className="flex items-center justify-between border-b border-seam px-5 py-3">
					<h2 className="text-sm font-semibold text-ink">{title}</h2>
					<button
						type="button"
						onClick={onClose}
						aria-label="Close"
						className="rounded-[var(--radius-control)] p-1 text-dim transition-colors hover:bg-raised hover:text-ink"
					>
						<UiIcon path={mdiClose} size="1rem" />
					</button>
				</div>
				<div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
				{footer && (
					<div className="flex justify-end gap-2 border-t border-seam px-5 py-3">
						{footer}
					</div>
				)}
			</aside>
		</div>
	);
}

export default Drawer;
