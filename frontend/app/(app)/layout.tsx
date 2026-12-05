"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { AppShell } from "@/app/components/shell/AppShell";
import { useSession } from "@/app/hooks/useSession";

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
		if (!session) {
			router.replace(`/login?next=${encodeURIComponent(pathname)}`);
		}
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
