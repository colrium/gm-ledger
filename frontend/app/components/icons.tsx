import React from "react";

/**
 * The icon set. Every glyph is drawn here on a 20px grid with a single 1.5
 * stroke and `currentColor`, so icons inherit the text colour of the surface
 * they sit on. No emoji, no icon font, no third-party dependency.
 */

export type IconName =
	| "dashboard"
	| "play"
	| "analyze"
	| "library"
	| "progress"
	| "repertoire"
	| "settings"
	| "first"
	| "prev"
	| "next"
	| "last"
	| "flip"
	| "close"
	| "upload"
	| "check"
	| "undo"
	| "sun"
	| "moon"
	| "link"
	| "refresh"
	| "trash"
	| "target"
	| "clock"
	| "book"
	| "sort"
	| "user"
	| "sound"
	| "mute";

const PATHS: Record<IconName, React.ReactNode> = {
	// Speaker with two sound waves.
	sound: (
		<>
			<path d="M4.25 8.25h2.5l3.5-2.75v9L6.75 11.75h-2.5z" />
			<path d="M13.25 7.75a3.25 3.25 0 010 4.5M15.5 5.75a6 6 0 010 8.5" />
		</>
	),
	// Same speaker, notched out.
	mute: (
		<>
			<path d="M4.25 8.25h2.5l3.5-2.75v9L6.75 11.75h-2.5z" />
			<path d="M13.25 8.25l4 4M17.25 8.25l-4 4" />
		</>
	),
	// A ledger: frame with a spine and two ruled rows.
	dashboard: (
		<>
			<rect x="2.75" y="3.25" width="14.5" height="13.5" rx="1.5" />
			<path d="M6.25 3.25v13.5M6.25 7.25h11M6.25 11.25h11" />
		</>
	),
	// A branching move tree: the root on the left, its replies to the right.
	repertoire: (
		<>
			<circle cx="4.75" cy="10" r="1.75" />
			<path d="M6.5 10h3.25M9.75 4.75V10M9.75 15.25V10M9.75 4.75h4.75M9.75 10h4.75M9.75 15.25h4.75" />
		</>
	),
	// Knight on a board edge.
	play: (
		<>
			<path d="M10 17.25v-6.5" />
			<path d="M6.5 10.75v-6.5h6.75" />
			<path d="M6.5 8.25h3.5l3-2.5v6l-2.25 2H6.5" />
			<path d="M4.5 17.25h11" />
		</>
	),
	// Magnifier over a move arrow.
	analyze: (
		<>
			<circle cx="8.75" cy="8.75" r="5.25" />
			<path d="M12.75 12.75l3.75 3.75M6.5 9.5l1.5-1.5 1.5 1.5" />
		</>
	),
	// Row of game records.
	library: (
		<>
			<rect x="3.25" y="3.75" width="13.5" height="3" rx="1" />
			<rect x="3.25" y="8.5" width="13.5" height="3" rx="1" />
			<rect x="3.25" y="13.25" width="8.5" height="3" rx="1" />
		</>
	),
	// Rising trace.
	progress: (
		<>
			<path d="M3.25 16.25V3.75M3.25 16.25h13.5" />
			<path d="M6.25 12.75l3-3.5 2.5 2 4.5-5" />
		</>
	),
	// Sliders.
	settings: (
		<>
			<path d="M3.25 6.25h13.5M3.25 13.75h13.5" />
			<circle cx="7.25" cy="6.25" r="1.9" />
			<circle cx="12.75" cy="13.75" r="1.9" />
		</>
	),
	first: <path d="M5.25 5.25v9.5M14.75 5.75l-6 4.25 6 4.25z" />,
	prev: <path d="M12.75 5.75l-6 4.25 6 4.25z" />,
	next: <path d="M7.25 5.75l6 4.25-6 4.25z" />,
	last: <path d="M14.75 5.25v9.5M5.25 5.75l6 4.25-6 4.25z" />,
	flip: (
		<>
			<path d="M4.25 8.25a6 6 0 0 1 11-2.25" />
			<path d="M15.75 11.75a6 6 0 0 1-11 2.25" />
			<path d="M15.25 3.25v3h-3M4.75 16.75v-3h3" />
		</>
	),
	close: <path d="M5.25 5.25l9.5 9.5M14.75 5.25l-9.5 9.5" />,
	upload: (
		<>
			<path d="M10 12.75v-8M6.75 7.5L10 4.25l3.25 3.25" />
			<path d="M3.75 13.25v1.75a1 1 0 0 0 1 1h10.5a1 1 0 0 0 1-1v-1.75" />
		</>
	),
	check: <path d="M4.75 10.5l3.5 3.5 7-8" />,
	undo: (
		<>
			<path d="M7.25 6.25H13a3.5 3.5 0 0 1 0 7H7" />
			<path d="M9.25 3.5L6.25 6.25l3 2.75" />
		</>
	),
	sun: (
		<>
			<circle cx="10" cy="10" r="3.25" />
			<path d="M10 3.25v1.5M10 15.25v1.5M3.25 10h1.5M15.25 10h1.5M5.4 5.4l1.05 1.05M13.55 13.55l1.05 1.05M14.6 5.4l-1.05 1.05M6.45 13.55L5.4 14.6" />
		</>
	),
	moon: <path d="M15.75 12.4A6.25 6.25 0 0 1 7.6 4.25a6.25 6.25 0 1 0 8.15 8.15z" />,
	link: (
		<>
			<path d="M8.25 11.75a3 3 0 0 0 4.35.35l2.4-2.4a3 3 0 0 0-4.25-4.25l-1.35 1.35" />
			<path d="M11.75 8.25a3 3 0 0 0-4.35-.35l-2.4 2.4a3 3 0 0 0 4.25 4.25l1.35-1.35" />
		</>
	),
	refresh: (
		<>
			<path d="M15.75 10a5.75 5.75 0 1 1-1.7-4.07" />
			<path d="M15.75 3.75v3.5h-3.5" />
		</>
	),
	trash: (
		<>
			<path d="M4.75 6.25h10.5M8.25 6.25V4.5h3.5v1.75" />
			<path d="M6 6.25l.75 10.25h6.5l.75-10.25M8.75 9v4.75M11.25 9v4.75" />
		</>
	),
	// Crosshair for coaching focus.
	target: (
		<>
			<circle cx="10" cy="10" r="5.75" />
			<circle cx="10" cy="10" r="1.75" />
			<path d="M10 2.25v2.5M10 15.25v2.5M2.25 10h2.5M15.25 10h2.5" />
		</>
	),
	clock: (
		<>
			<circle cx="10" cy="10" r="6.75" />
			<path d="M10 5.75V10l2.75 1.75" />
		</>
	),
	book: (
		<>
			<path d="M3.75 4.75h4.5a2 2 0 0 1 2 2v9a1.75 1.75 0 0 0-1.75-1.75h-4.75z" />
			<path d="M16.25 4.75h-4.5a2 2 0 0 0-2 2v9a1.75 1.75 0 0 1 1.75-1.75h4.75z" />
		</>
	),
	// Sort control: a caret over two bars. The caller rotates it for ascending.
	sort: (
		<>
			<path d="M5.25 8.5L8 5.25l2.75 3.25M8 5.5v9.25" />
			<path d="M13 8.75h3.75M13 12.25h3.75M13 15.75h3.75" />
		</>
	),
	// Head + shoulders.
	user: (
		<>
			<circle cx="10" cy="6.75" r="2.9" />
			<path d="M4.25 16.25c1.1-3.1 3.2-4.6 5.75-4.6s4.65 1.5 5.75 4.6" />
		</>
	),
};

export function Icon({
	name,
	size = 18,
	className = "",
	strokeWidth = 1.5,
}: {
	name: IconName;
	size?: number;
	className?: string;
	strokeWidth?: number;
}) {
	return (
		<svg
			viewBox="0 0 20 20"
			width={size}
			height={size}
			fill="none"
			stroke="currentColor"
			strokeWidth={strokeWidth}
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			focusable="false"
			className={`shrink-0 ${className}`}
		>
			{PATHS[name]}
		</svg>
	);
}

export default Icon;
