"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

/** Where the bar sits while the next route is still loading. */
const STEPS = [
	{ after: 0, value: 15 },
	{ after: 180, value: 45 },
	{ after: 620, value: 70 },
	{ after: 1400, value: 85 },
];
/** How long a completed bar stays at 100% before it fades out. */
const FADE_MS = 220;
/** A click that never changes the route must not leave the bar stuck. */
const GIVE_UP_MS = 8000;

/**
 * A two-pixel accent bar at the top of the app while a route is loading.
 * Client navigations are started by the click on an internal link (and by
 * back/forward) and finished by the pathname change, so the bar tracks the
 * real transition rather than a fixed animation. Decorative: it is aria-hidden
 * and never takes pointer events.
 */
export function RouteProgress() {
	const pathname = usePathname();
	const [visible, setVisible] = useState(false);
	const [value, setValue] = useState(0);
	const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
	const running = useRef(false);

	const clearTimers = useCallback(() => {
		for (const timer of timers.current) clearTimeout(timer);
		timers.current = [];
	}, []);

	const finish = useCallback(() => {
		clearTimers();
		setValue(100);
		timers.current.push(
			setTimeout(() => {
				running.current = false;
				setVisible(false);
				setValue(0);
			}, FADE_MS),
		);
	}, [clearTimers]);

	const start = useCallback(() => {
		// A second navigation during the fade restarts the bar rather than
		// letting the first one's hide timer clear it mid-transition.
		clearTimers();
		running.current = true;
		setVisible(true);
		setValue(STEPS[0].value);
		for (const step of STEPS.slice(1)) {
			timers.current.push(setTimeout(() => setValue(step.value), step.after));
		}
		timers.current.push(setTimeout(finish, GIVE_UP_MS));
	}, [finish, clearTimers]);

	useEffect(() => {
		const onClick = (event: MouseEvent) => {
			if (event.defaultPrevented || event.button !== 0) return;
			if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
				return;
			}
			const anchor = (event.target as HTMLElement | null)?.closest("a");
			if (!anchor) return;
			const href = anchor.getAttribute("href");
			if (!href || !href.startsWith("/")) return;
			if (anchor.target === "_blank" || anchor.hasAttribute("download")) {
				return;
			}
			const next = new URL(href, window.location.href);
			const current = new URL(window.location.href);
			if (
				next.pathname === current.pathname &&
				next.search === current.search
			) {
				return;
			}
			start();
		};

		document.addEventListener("click", onClick);
		window.addEventListener("popstate", start);
		return () => {
			document.removeEventListener("click", onClick);
			window.removeEventListener("popstate", start);
			clearTimers();
		};
	}, [start, clearTimers]);

	// The route changed: complete whatever the click started. The completion
	// runs from a timer rather than straight in the effect, so it is a normal
	// state update after the navigation commits.
	useEffect(() => {
		if (!running.current) return;
		const timer = setTimeout(finish, 0);
		return () => clearTimeout(timer);
	}, [pathname, finish]);

	return (
		<div
			aria-hidden="true"
			className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5"
		>
			<div
				data-testid="route-progress-bar"
				className={`h-full bg-accent transition-[width,opacity] duration-[var(--duration-base)] ease-out ${
					visible ? "opacity-100" : "opacity-0"
				}`}
				style={{ width: `${value}%` }}
			/>
		</div>
	);
}

export default RouteProgress;
