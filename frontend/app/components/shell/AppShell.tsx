"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useBackendHealth } from "@/app/hooks/useBackendHealth";
import { useTheme } from "@/app/hooks/useTheme";

const NAV_ITEMS = [
	{ href: "/", label: "Dashboard", icon: "🏠" },
	{ href: "/play", label: "Play", icon: "♟️" },
	{ href: "/analyze", label: "Analyze", icon: "🔍" },
	{ href: "/library", label: "Library", icon: "📚" },
	{ href: "/progress", label: "Progress", icon: "📈" },
	{ href: "/settings", label: "Settings", icon: "⚙️" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
	const pathname = usePathname();
	const health = useBackendHealth();
	const [theme, setTheme] = useTheme();

	const healthBadge =
		health === "checking"
			? { text: "Checking…", cls: "bg-neutral-200 text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300" }
			: health === "online"
				? { text: "Backend online", cls: "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300" }
				: { text: "Offline mode", cls: "bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-300" };

	return (
		<div className="flex min-h-screen flex-col bg-neutral-50 dark:bg-neutral-900 md:flex-row">
			{/* Sidebar: fixed column on desktop, horizontal scroller on mobile. */}
			<aside className="flex shrink-0 flex-col border-b border-neutral-200 bg-white md:h-screen md:w-56 md:border-b-0 md:border-r dark:border-neutral-700 dark:bg-neutral-800">
				<div className="flex items-center justify-between gap-3 px-4 py-3 md:block md:py-5">
					<Link href="/" className="block">
						<span className="text-lg font-extrabold tracking-tight text-neutral-900 dark:text-neutral-50">
							GML
						</span>
						<span className="hidden text-xs text-neutral-500 md:block dark:text-neutral-400">
							Grand Master Ledger
						</span>
					</Link>
					<button
						type="button"
						onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
						aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
						className="shrink-0 rounded px-2 py-1 text-xs font-semibold text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 md:hidden dark:text-neutral-400 dark:hover:bg-neutral-700 dark:hover:text-neutral-200"
					>
						{theme === "dark" ? "☀️" : "🌙"}
					</button>
				</div>
				<nav aria-label="Main navigation" className="flex-1 px-2 md:pb-2">
					{/* Horizontally scrollable on mobile so the board keeps the width. */}
					<ul className="flex gap-1 overflow-x-auto pb-2 md:block md:space-y-1 md:overflow-visible md:pb-0">
						{NAV_ITEMS.map((item) => {
							const active =
								item.href === "/"
									? pathname === "/"
									: pathname.startsWith(item.href);
							return (
								<li key={item.href} className="shrink-0 md:shrink">
									<Link
										href={item.href}
										aria-current={active ? "page" : undefined}
										className={`flex items-center gap-2 rounded px-3 py-2 text-sm font-semibold whitespace-nowrap transition-colors md:gap-3 ${
											active
												? "bg-[#81b64c]/10 text-[#5d8c33] dark:bg-[#81b64c]/20 dark:text-[#a3d977]"
												: "text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-700"
										}`}
									>
										<span aria-hidden="true">{item.icon}</span>
										{item.label}
									</Link>
								</li>
							);
						})}
					</ul>
				</nav>
				<div className="hidden px-4 py-4 md:block">
					<button
						type="button"
						onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
						className="text-xs font-semibold text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200"
					>
						{theme === "dark" ? "☀️ Light mode" : "🌙 Dark mode"}
					</button>
				</div>
			</aside>

			{/* Main column */}
			<div className="flex min-w-0 flex-1 flex-col">
				<header className="flex items-center justify-between border-b border-neutral-200 bg-white px-4 py-3 sm:px-6 dark:border-neutral-700 dark:bg-neutral-800">
					<span className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">
						{NAV_ITEMS.find((item) =>
							item.href === "/"
								? pathname === "/"
								: pathname.startsWith(item.href),
						)?.label ?? "GML"}
					</span>
					<span
						className={`rounded-full px-2.5 py-1 text-xs font-semibold ${healthBadge.cls}`}
						data-testid="backend-health"
					>
						{healthBadge.text}
					</span>
				</header>
				<main className="flex-1 p-4 sm:p-6">{children}</main>
			</div>
		</div>
	);
}

export default AppShell;
