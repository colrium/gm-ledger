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
		<div className="flex min-h-screen bg-neutral-50 dark:bg-neutral-900">
			{/* Sidebar */}
			<aside className="flex w-56 shrink-0 flex-col border-r border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-800">
				<div className="px-4 py-5">
					<Link href="/" className="block">
						<span className="text-lg font-extrabold tracking-tight text-neutral-900 dark:text-neutral-50">
							GML
						</span>
						<span className="block text-xs text-neutral-500 dark:text-neutral-400">
							Grand Master Ledger
						</span>
					</Link>
				</div>
				<nav aria-label="Main navigation" className="flex-1 px-2">
					<ul className="space-y-1">
						{NAV_ITEMS.map((item) => {
							const active =
								item.href === "/"
									? pathname === "/"
									: pathname.startsWith(item.href);
							return (
								<li key={item.href}>
									<Link
										href={item.href}
										aria-current={active ? "page" : undefined}
										className={`flex items-center gap-3 rounded px-3 py-2 text-sm font-semibold transition-colors ${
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
				<div className="px-4 py-4">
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
				<header className="flex items-center justify-between border-b border-neutral-200 bg-white px-6 py-3 dark:border-neutral-700 dark:bg-neutral-800">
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
				<main className="flex-1 p-6">{children}</main>
			</div>
		</div>
	);
}

export default AppShell;
