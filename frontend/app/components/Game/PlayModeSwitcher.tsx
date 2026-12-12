"use client";

import Link from "next/link";

export type PlayMode = "two" | "bot" | "coach";

const MODES: { id: PlayMode; label: string; href: string }[] = [
	{ id: "two", label: "Two players", href: "/play" },
	{ id: "bot", label: "vs Bot", href: "/play?mode=bot" },
	{ id: "coach", label: "Coach", href: "/play?mode=coach" },
];

/**
 * Mode switcher for `/play`. Modes are links, so each one is deep-linkable
 * (`/play?mode=bot`) and the browser can go back between them.
 */
export function PlayModeSwitcher({ mode }: { mode: PlayMode }) {
	return (
		<div
			role="group"
			aria-label="Play mode"
			className="flex w-fit overflow-hidden rounded-[var(--radius-tight)] border border-seam"
		>
			{MODES.map((item, i) => {
				const active = item.id === mode;
				return (
					<Link
						key={item.id}
						href={item.href}
						aria-current={active ? "page" : undefined}
						className={`flex h-8 items-center px-3 text-sm font-medium transition-colors ${
							i > 0 ? "border-l border-seam" : ""
						} ${
							active
								? "bg-accent text-accent-ink"
								: "bg-raised text-muted hover:text-ink"
						}`}
					>
						{item.label}
					</Link>
				);
			})}
		</div>
	);
}

export default PlayModeSwitcher;
