import React from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md";

const VARIANTS: Record<ButtonVariant, string> = {
	primary:
		"bg-accent text-accent-ink hover:bg-accent-strong border border-transparent",
	secondary:
		"bg-raised text-ink border border-seam hover:border-seam-strong hover:bg-panel",
	ghost:
		"bg-transparent text-muted border border-transparent hover:bg-raised hover:text-ink",
	danger:
		"bg-transparent text-danger border border-seam hover:border-danger hover:bg-danger/10",
};

const SIZES: Record<Size, string> = {
	sm: "h-7 px-2.5 text-xs gap-1.5",
	md: "h-9 px-3.5 text-sm gap-2",
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
	variant?: ButtonVariant;
	size?: Size;
}

/** Standard web button: 1px seam, 12px radius, no shadow. */
export function Button({
	variant = "secondary",
	size = "md",
	className = "",
	type = "button",
	...rest
}: ButtonProps) {
	return (
		<button
			type={type}
			className={`inline-flex shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-control)] font-medium transition-colors duration-100 disabled:cursor-not-allowed disabled:opacity-45 ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
			{...rest}
		/>
	);
}

export default Button;
