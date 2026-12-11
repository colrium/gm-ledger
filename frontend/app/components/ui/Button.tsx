import React from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md";

const VARIANTS: Record<ButtonVariant, string> = {
	primary:
		"bg-accent text-accent-ink border border-transparent shadow-[var(--lift-2)] hover:bg-accent-strong active:translate-y-px active:shadow-[var(--lift-1)]",
	secondary:
		"bg-raised text-ink border border-seam shadow-[var(--lift-1)] hover:border-seam-strong hover:bg-panel active:translate-y-px",
	ghost:
		"bg-transparent text-muted border border-transparent hover:bg-raised hover:text-ink",
	danger:
		"bg-transparent text-danger border border-seam hover:border-danger hover:bg-danger/10 active:translate-y-px",
};

const SIZES: Record<Size, string> = {
	sm: "h-8 px-2.5 text-xs gap-1.5",
	md: "h-9 px-3.5 text-[13px] gap-2",
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
	variant?: ButtonVariant;
	size?: Size;
	/**
	 * Loading keeps the label and runs a 2px indeterminate rule along the
	 * bottom edge (DESIGN.md). No spinner sits inside a button.
	 */
	loading?: boolean;
}

/** Standard button: control radius, elevation by variant, one primary. */
export function Button({
	variant = "secondary",
	size = "md",
	loading = false,
	className = "",
	type = "button",
	children,
	disabled,
	...rest
}: ButtonProps) {
	return (
		<button
			type={type}
			aria-busy={loading || undefined}
			disabled={disabled || loading}
			className={`relative inline-flex shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-[var(--radius-control)] font-medium transition-[translate,box-shadow,background-color,border-color] duration-[var(--duration-fast)] disabled:cursor-not-allowed disabled:opacity-45 ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
			{...rest}
		>
			{children}
			{loading && (
				<span
					aria-hidden="true"
					className="absolute inset-x-0 bottom-0 h-0.5 overflow-hidden"
				>
					<span className="button-loading-rule block h-full w-1/3 bg-current" />
				</span>
			)}
		</button>
	);
}

export default Button;
