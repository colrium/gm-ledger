"use client";

import Icon from "@mdi/react";
import {
	mdiAccount,
	mdiAccountCog,
	mdiBookOpenVariant,
	mdiBookshelf,
	mdiCalendarCheckOutline,
	mdiChartLine,
	mdiChessKnight,
	mdiCogOutline,
	mdiCompassOutline,
	mdiFileTree,
	mdiMagnify,
	mdiSchool,
	mdiTarget,
	mdiViewDashboard,
	mdiWeatherNight,
	mdiWeatherSunny,
} from "@mdi/js";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useBackendHealth } from "@/app/hooks/useBackendHealth";
import { useSession } from "@/app/hooks/useSession";
import { useTheme } from "@/app/hooks/useTheme";
import { getCurrentUserId } from "@/app/lib/auth";
import { recordPathname } from "@/app/lib/routeTracking";
import { syncTimezoneOnce } from "@/app/lib/timezone";
import { useAccountStore } from "@/app/store/accountStore";
import { RouteProgress } from "./RouteProgress";
import { CommandPalette } from "@/app/components/ui/CommandPalette";
import { ToastProvider } from "@/app/components/ui/Toast";

const NAV_ITEMS: { href: string; label: string; icon: string }[] = [
	{ href: "/", label: "Dashboard", icon: mdiViewDashboard },
	{ href: "/analyze", label: "Analyze", icon: mdiMagnify },
	{ href: "/library", label: "Library", icon: mdiBookshelf },
	{ href: "/progress", label: "Progress", icon: mdiChartLine },
	{ href: "/repertoire", label: "Repertoire", icon: mdiFileTree },
	{ href: "/play", label: "Play", icon: mdiChessKnight },
	{ href: "/puzzles", label: "Puzzles", icon: mdiTarget },
	{ href: "/review", label: "Review", icon: mdiBookOpenVariant },
	{ href: "/training", label: "Training", icon: mdiSchool },
	{ href: "/session", label: "Session", icon: mdiCalendarCheckOutline },
	{ href: "/lab", label: "Lab", icon: mdiCompassOutline },
	{ href: "/settings", label: "Settings", icon: mdiCogOutline },
];

/** Shown only to an admin; the page refuses a player as well. */
const ADMIN_ITEM: { href: string; label: string; icon: string } = {
	href: "/admin",
	label: "Admin",
	icon: mdiAccountCog,
};

const isActive = (pathname: string, href: string) =>
	href === "/" ? pathname === "/" : pathname.startsWith(href);

export function AppShell({ children }: { children: React.ReactNode }) {
	const pathname = usePathname();
	const health = useBackendHealth();
	// The gate only renders this shell for a stored session; the store keeps
	// this header in step with every login, profile change and sign-out.
	const session = useSession();
	// An admin gets one more route; a player never sees the row.
	const items =
		session?.user.role === "ADMIN" ? [...NAV_ITEMS, ADMIN_ITEM] : NAV_ITEMS;
	// Idempotent: records real client-side route changes so /library can tell
	// an arrival from a direct load. Repeated renders of one path are no-ops.
	recordPathname(pathname);
	const [theme, setTheme] = useTheme();
	const setUser = useAccountStore((s) => s.setUser);
	const setTimezone = useAccountStore((s) => s.setTimezone);

	// The account cache is per user: bind it to whoever the session belongs to.
	useEffect(() => {
		setUser(getCurrentUserId());
	}, [setUser]);

	// Snapshots and tilt buckets are only honest in the player's own timezone.
	// Send it once per signed-in session, and only when the server disagrees.
	useEffect(() => {
		if (!session) return;
		// Best effort: a failed update leaves the server on its last zone.
		void syncTimezoneOnce(session.user.id, session.user.timezone)
			.then((zone) => {
				if (zone) setTimezone(zone);
			})
			.catch(() => {
				/* offline or refused: nothing to correct locally */
			});
	}, [session, setTimezone]);

	const current =
		items.find((item) => isActive(pathname, item.href))?.label ?? "GML";

	const healthState = {
		checking: { label: "Checking engine", color: "var(--dim)" },
		online: { label: "Engine online", color: "var(--best)" },
		offline: { label: "Offline: local only", color: "var(--inaccuracy)" },
	}[health];

	return (
		<ToastProvider>
		<div className="flex min-h-dvh flex-col bg-canvas md:flex-row">
			<RouteProgress />
			<CommandPalette items={items} />
			{/* Nav rail on desktop. The product lives or dies on the board, so the
			    rail is a fixed 216px column and never competes for that width. It
			    sticks so the nav stays reachable however far the content scrolls. */}
			<aside className="hidden w-54 shrink-0 flex-col border-r border-seam bg-panel md:sticky md:top-0 md:flex md:h-dvh md:self-start md:overflow-y-auto">
				<div className="flex h-14 items-center gap-2 border-b border-seam px-4">
					<Link href="/" className="flex items-baseline gap-2">
						<span className="text-[15px] font-semibold tracking-tight text-ink">
							GM
						</span>
						<span className="text-[11px] text-dim">Ledger</span>
					</Link>
				</div>

				<nav aria-label="Main navigation" className="flex-1 p-2">
					<ul className="space-y-0.5">
						{items.map((item) => {
							const active = isActive(pathname, item.href);
							return (
								<li key={item.href}>
									<Link
										href={item.href}
										aria-current={
											active ? "page" : undefined
										}
										className={`flex items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-[13px] font-medium transition-colors ${
											active
												? "bg-raised text-ink"
												: "text-muted hover:bg-raised/60 hover:text-ink"
										}`}
									>
										<Icon
											path={item.icon}
											size="1.0625rem"
											className={
												active
													? "shrink-0 text-accent"
													: "shrink-0 text-dim"
											}
										/>
										{item.label}
									</Link>
								</li>
							);
						})}
					</ul>
				</nav>

				<div className="border-t border-seam p-2">
					<button
						type="button"
						onClick={() =>
							setTheme(theme === "dark" ? "light" : "dark")
						}
						className="flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-[13px] font-medium text-muted transition-colors hover:bg-raised/60 hover:text-ink"
					>
						<Icon
							path={
								theme === "dark"
									? mdiWeatherSunny
									: mdiWeatherNight
							}
							size="1.0625rem"
							className="shrink-0 text-dim"
						/>
						{theme === "dark" ? "Light theme" : "Dark theme"}
					</button>
				</div>
			</aside>

			{/* The working column: status bar over content. The status bar belongs
			    above the content, not beside the rail: a row child without a
			    basis would steal a full measure of width from every screen. */}
			<div className="flex min-w-0 flex-1 flex-col">
				{/* Status bar: where you are, and whether the engine is reachable. */}
				<header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-seam bg-panel/95 px-4 backdrop-blur-sm md:px-6">
					<div className="flex min-w-0 items-center gap-3">
						<Link
							href="/"
							className="text-[15px] font-semibold tracking-tight text-ink md:hidden"
						>
							GML
						</Link>
						<h2 className="hidden truncate text-[13px] font-medium text-muted md:block">
							{current}
						</h2>
					</div>
					<div className="flex shrink-0 items-center gap-3">
						<span
							className="flex items-center gap-2 text-[11px] font-medium text-dim"
							data-testid="backend-health"
						>
							<span
								aria-hidden="true"
								className="h-1.5 w-1.5 rounded-full"
								style={{ background: healthState.color }}
							/>
							{healthState.label}
						</span>
						<Link
							href="/settings"
							className="flex items-center gap-1.5 rounded-[3px] px-2 py-1 text-[11px] font-medium text-muted transition-colors hover:bg-raised hover:text-ink"
							data-testid="account-chip"
						>
							<Icon
								path={mdiAccount}
								size="0.9375rem"
								className="shrink-0 text-accent"
							/>
							{session?.user.username ??
								session?.user.email?.split("@")[0] ??
								"Account"}
						</Link>
					</div>
				</header>

				<main className="min-w-0 flex-1 pb-20 md:pb-0">{children}</main>
			</div>

			{/* Mobile: a bottom tab bar keeps the full width for the board. */}
			<nav
				aria-label="Main navigation"
				className="fixed inset-x-0 bottom-0 z-30 border-t border-seam bg-panel/95 backdrop-blur-sm md:hidden"
			>
				{/* Ten routes never fit one phone width at a legible size, so the bar
				    scrolls sideways with full labels instead of truncating them. */}
				<ul className="flex overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
					{items.map((item) => {
						const active = isActive(pathname, item.href);
						return (
							<li key={item.href} className="min-w-16 flex-1">
								<Link
									href={item.href}
									aria-current={active ? "page" : undefined}
									className={`flex h-14 flex-col items-center justify-center gap-1 whitespace-nowrap px-2 text-[10px] font-medium transition-colors ${
										active ? "text-accent" : "text-dim"
									}`}
								>
									<Icon
										path={item.icon}
										size="1.125rem"
										className="shrink-0"
									/>
									<span>{item.label}</span>
								</Link>
							</li>
						);
					})}
				</ul>
			</nav>
		</div>
		</ToastProvider>
	);
}

export default AppShell;
