import React from "react";
import { mdiChevronDown } from "@mdi/js";
import { UiIcon } from "./UiIcon";

/** Native select on the inset well, control radius, chevron at 16px. */
export function Select({
	className = "",
	children,
	...rest
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
	return (
		<span className="relative block w-full">
			<select
				className={`h-9 w-full appearance-none rounded-[var(--radius-control)] border border-seam bg-inset px-3 pr-8 text-sm text-ink shadow-[var(--lift-0)] transition-colors duration-[var(--duration-fast)] hover:border-seam-strong focus:border-accent ${className}`}
				{...rest}
			>
				{children}
			</select>
			<UiIcon
				path={mdiChevronDown}
				size="1rem"
				className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-dim"
			/>
		</span>
	);
}

export default Select;
