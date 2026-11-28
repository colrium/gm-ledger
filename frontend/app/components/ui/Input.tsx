import React from "react";

/** Text input on the inset well, with a seam that becomes the accent on focus. */
export function Input({
	className = "",
	...rest
}: React.InputHTMLAttributes<HTMLInputElement>) {
	return (
		<input
			className={`h-9 w-full rounded-[3px] border border-seam bg-inset px-3 text-sm text-ink transition-colors placeholder:text-dim hover:border-seam-strong focus:border-accent focus:outline-none ${className}`}
			{...rest}
		/>
	);
}

/** Monospace text area for PGN and FEN — long data, so the mono face is honest. */
export function TextArea({
	className = "",
	...rest
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
	return (
		<textarea
			className={`w-full resize-y rounded-[3px] border border-seam bg-inset p-3 font-mono text-xs leading-relaxed text-ink transition-colors placeholder:text-dim hover:border-seam-strong focus:border-accent focus:outline-none ${className}`}
			{...rest}
		/>
	);
}

export function Field({
	label,
	hint,
	htmlFor,
	children,
	className = "",
}: {
	label: string;
	hint?: string;
	htmlFor?: string;
	children: React.ReactNode;
	className?: string;
}) {
	return (
		<div className={className}>
			<label
				htmlFor={htmlFor}
				className="mb-1.5 block text-xs font-medium text-muted"
			>
				{label}
			</label>
			{children}
			{hint && <p className="mt-1.5 text-xs text-dim">{hint}</p>}
		</div>
	);
}

export default Input;
