"use client";

import React, { useEffect } from "react";
import Icon from "@mdi/react";
import { mdiClose } from "@mdi/js";

export interface ModalProps {
	open: boolean;
	title: string;
	onClose: () => void;
	children: React.ReactNode;
	footer?: React.ReactNode;
}

export function Modal({ open, title, onClose, children, footer }: ModalProps) {
	useEffect(() => {
		if (!open) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") onClose();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [open, onClose]);

	if (!open) return null;

	return (
		<div
			className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
			onClick={onClose}
			role="presentation"
		>
			<div
				role="dialog"
				aria-modal="true"
				aria-label={title}
				className="w-full max-w-md rounded-[5px] border border-seam-strong bg-panel shadow-[0_24px_60px_-12px_rgb(0_0_0/0.55)]"
				onClick={(e) => e.stopPropagation()}
			>
				<div className="flex items-center justify-between border-b border-seam px-4 py-3">
					<h2 className="text-sm font-semibold text-ink">{title}</h2>
					<button
						type="button"
						onClick={onClose}
						aria-label="Close"
						className="-mr-1 rounded-[3px] p-1 text-dim transition-colors hover:bg-raised hover:text-ink"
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
