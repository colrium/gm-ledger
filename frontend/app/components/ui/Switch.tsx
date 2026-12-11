"use client";

import React from "react";

/** Switch: a control radius track with a knob that slides on transform. */
export function Switch({
	checked,
	onCheckedChange,
	label,
	disabled = false,
}: {
	checked: boolean;
	onCheckedChange: (next: boolean) => void;
	label: string;
	disabled?: boolean;
}) {
	return (
		<button
			type="button"
			role="switch"
			aria-checked={checked}
			aria-label={label}
			disabled={disabled}
			onClick={() => onCheckedChange(!checked)}
			className={`relative h-6 w-11 shrink-0 rounded-[var(--radius-control)] border transition-colors duration-[var(--duration-fast)] disabled:cursor-not-allowed disabled:opacity-45 ${
				checked
					? "border-transparent bg-accent shadow-[var(--lift-1)]"
					: "border-seam bg-inset shadow-[var(--lift-0)]"
			}`}
		>
			<span
				aria-hidden="true"
				className={`absolute top-1/2 left-1 h-4 w-4 -translate-y-1/2 rounded-[var(--radius-tight)] transition-transform duration-[var(--duration-base)] ${
					checked
						? "translate-x-5 bg-accent-ink"
						: "translate-x-0 bg-muted"
				}`}
			/>
		</button>
	);
}

export default Switch;
