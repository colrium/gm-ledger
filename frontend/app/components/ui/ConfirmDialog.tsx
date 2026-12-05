"use client";

import { useState } from "react";
import { Button, Input, Modal } from ".";

export interface ConfirmDialogProps {
	open: boolean;
	title: string;
	description: string;
	/** The exact username (or "3 users") the admin has to reproduce. */
	expected: string;
	confirmLabel?: string;
	onClose: () => void;
	onConfirm: () => void;
}

/**
 * A destructive confirmation that cannot be dismissed with one click: the
 * dialog is the backend's `?confirm=` rule on screen, so a bulk delete
 * carries the count and a single one the username.
 */
export function ConfirmDialog({
	open,
	title,
	description,
	expected,
	confirmLabel = "Delete",
	onClose,
	onConfirm,
}: ConfirmDialogProps) {
	const [value, setValue] = useState("");

	// The parent only closes through `onClose` or `onConfirm`, and both
	// reset the field, so a reopened dialog never keeps the last handle.
	const close = () => {
		setValue("");
		onClose();
	};
	const matches = value.trim() === expected;

	return (
		<Modal
			open={open}
			title={title}
			onClose={close}
			footer={
				<>
					<Button variant="ghost" onClick={close}>
						Cancel
					</Button>
					<Button
						variant="danger"
						disabled={!matches}
						onClick={() => {
							setValue("");
							onConfirm();
						}}
					>
						{confirmLabel}
					</Button>
				</>
			}
		>
			<p>{description}</p>
			<label
				htmlFor="confirm-dialog-handle"
				className="mt-4 block text-xs font-medium text-muted"
			>
				Type <span className="font-mono text-ink">{expected}</span> to confirm
			</label>
			<Input
				id="confirm-dialog-handle"
				className="mt-1.5 font-mono"
				value={value}
				onChange={(event) => setValue(event.target.value)}
				placeholder={expected}
				autoComplete="off"
			/>
		</Modal>
	);
}

export default ConfirmDialog;
