"use client";

import React, { useEffect } from "react";
import { Button } from "./Button";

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
			className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
			onClick={onClose}
			role="presentation"
		>
			<div
				role="dialog"
				aria-modal="true"
				aria-label={title}
				className="w-full max-w-md rounded-lg border border-neutral-200 bg-white shadow-xl dark:border-neutral-700 dark:bg-neutral-800"
				onClick={(e) => e.stopPropagation()}
			>
				<div className="flex items-center justify-between border-b border-neutral-200 px-4 py-3 dark:border-neutral-700">
					<h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
						{title}
					</h2>
					<Button variant="ghost" size="sm" onClick={onClose} aria-label="Close">
						✕
					</Button>
				</div>
				<div className="px-4 py-4 text-sm text-neutral-700 dark:text-neutral-300">
					{children}
				</div>
				{footer && (
					<div className="flex justify-end gap-2 border-t border-neutral-200 px-4 py-3 dark:border-neutral-700">
						{footer}
					</div>
				)}
			</div>
		</div>
	);
}

export default Modal;
