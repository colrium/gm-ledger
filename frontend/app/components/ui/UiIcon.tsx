import MdiIcon from "@mdi/react";
import type { ComponentProps } from "react";

/**
 * The one UI icon wrapper (DESIGN.md, root AGENTS.md rule 3). Every UI glyph
 * beyond the GLM board pieces renders through here, over `@mdi/react` with
 * `@mdi/js` path data. Sizes are rem strings so a pixel size stays a pixel
 * size, one size per context (14px dense rows, 16px controls, 20px nav), and
 * `shrink-0` is the default so an icon never collapses inside a flex row.
 */
export interface UiIconProps {
	path: string;
	title?: string;
	/** Rem string preferred; a number is em, as in `@mdi/react`. */
	size?: ComponentProps<typeof MdiIcon>["size"];
	color?: string;
	className?: string;
}

export function UiIcon({
	path,
	title,
	size = "1rem",
	color,
	className = "shrink-0",
}: UiIconProps) {
	return (
		<MdiIcon
			path={path}
			title={title}
			size={size}
			color={color}
			className={className}
		/>
	);
}

export default UiIcon;
