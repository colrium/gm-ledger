import React from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
	primary:
		"bg-[#81b64c] text-white hover:bg-[#709943] focus-visible:outline-[#81b64c]",
	secondary:
		"bg-neutral-200 text-neutral-900 hover:bg-neutral-300 dark:bg-neutral-700 dark:text-neutral-100 dark:hover:bg-neutral-600 focus-visible:outline-neutral-400",
	ghost:
		"bg-transparent text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800 focus-visible:outline-neutral-400",
	danger:
		"bg-red-600 text-white hover:bg-red-700 focus-visible:outline-red-600",
};

const SIZES: Record<Size, string> = {
	sm: "px-2.5 py-1.5 text-xs",
	md: "px-4 py-2 text-sm",
	lg: "px-5 py-2.5 text-base",
};

export interface ButtonProps
	extends React.ButtonHTMLAttributes<HTMLButtonElement> {
	variant?: Variant;
	size?: Size;
}

export function Button({
	variant = "primary",
	size = "md",
	className = "",
	type = "button",
	...rest
}: ButtonProps) {
	return (
		<button
			type={type}
			className={`inline-flex items-center justify-center gap-2 rounded font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
			{...rest}
		/>
	);
}

export default Button;
