import React from "react";

export function Spinner({
	size = "md",
	label,
}: {
	size?: "sm" | "md" | "lg";
	label?: string;
}) {
	const dimensions =
		size === "sm" ? "h-3.5 w-3.5" : size === "lg" ? "h-7 w-7" : "h-5 w-5";
	return (
		<span role="status" aria-live="polite" className="inline-flex items-center gap-2">
			<span
				className={`${dimensions} inline-block animate-spin rounded-full border-2 border-seam-strong border-t-accent`}
				aria-hidden="true"
			/>
			<span className="sr-only">{label ?? "Loading"}</span>
		</span>
	);
}

/** Skeleton block used where a panel's contents are still arriving. */
export function Skeleton({ className = "" }: { className?: string }) {
	return (
		<div
			aria-hidden="true"
			className={`skeleton-breath rounded-[var(--radius-control)] bg-raised ${className}`}
		/>
	);
}

export default Spinner;
