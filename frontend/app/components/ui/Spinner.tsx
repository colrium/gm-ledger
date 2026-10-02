import React from "react";

export function Spinner({
	size = "md",
	label,
}: {
	size?: "sm" | "md" | "lg";
	label?: string;
}) {
	const dimensions =
		size === "sm" ? "h-4 w-4" : size === "lg" ? "h-10 w-10" : "h-6 w-6";
	return (
		<span role="status" aria-live="polite">
			<span
				className={`inline-block ${dimensions} animate-spin rounded-full border-2 border-neutral-300 border-t-[#81b64c] dark:border-neutral-600`}
				aria-hidden="true"
			/>
			<span className="sr-only">{label ?? "Loading"}</span>
		</span>
	);
}

export default Spinner;
