"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { AppShell } from "@/app/components/shell/AppShell";
import { useSession } from "@/app/hooks/useSession";
import { getStoredSession } from "@/app/lib/auth";

/**
 * Every page in this group needs a session. The session lives only in
 * localStorage, so the first client render has none (the server snapshot is
 * null) and the gate shows a splash until the store reports one. A visitor
 * without a session is sent to `/login` with the page they asked for, and the
 * login page returns them there. Nothing under this layout renders first.
 */
export default function AppLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	const router = useRouter();
	const pathname = usePathname();
	const session = useSession();

	useEffect(() => {
		if (session) return;
		// `useSession` reports the null server snapshot until the store
		// subscribes, so a signed-in visitor must be read from storage here
		// rather than bounced through `/login`. Keep the query string too, or
		// a shared `/analyze?gameId=...` link comes back without its game.
		if (getStoredSession()) return;
		const target =
			typeof window === "undefined"
				? pathname
				: `${pathname}${window.location.search}`;
		router.replace(`/login?next=${encodeURIComponent(target)}`);
	}, [session, pathname, router]);

	if (!session) {
		return (
			<div className="flex min-h-dvh items-center justify-center bg-canvas px-4">
				<p role="status" className="text-sm text-dim">
					Checking your session…
				</p>
			</div>
		);
	}

	return <AppShell>{children}</AppShell>;
}
