import React from "react";

/** Checkbox in the accent colour, tight radius, 16px box. */
export const Checkbox = React.forwardRef<
	HTMLInputElement,
	React.InputHTMLAttributes<HTMLInputElement>
>(function Checkbox({ className = "", ...rest }, ref) {
	return (
		<input
			ref={ref}
			type="checkbox"
			style={{ accentColor: "var(--accent)" }}
			className={`h-4 w-4 shrink-0 cursor-pointer rounded-[var(--radius-tight)] ${className}`}
			{...rest}
		/>
	);
});

export default Checkbox;
