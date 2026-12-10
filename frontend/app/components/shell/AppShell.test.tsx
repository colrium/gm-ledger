import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { useAccountStore } from "@/app/store/accountStore";
import { AppShell } from "./AppShell";

const pathname = { current: "/repertoire/wizard" };

const session = {
	current: null as {
		user: { id: string; username: string; role: "USER" | "ADMIN" };
		token: string;
		expiresAt: string;
	} | null,
};

vi.mock("next/navigation", () => ({
	usePathname: () => pathname.current,
	// The command palette in the shell needs a router instance.
	useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/app/hooks/useBackendHealth", () => ({
	useBackendHealth: () => "online",
}));

vi.mock("@/app/hooks/useTheme", () => ({
	useTheme: () => ["dark", vi.fn()],
}));

vi.mock("@/app/hooks/useSession", () => ({
	useSession: () => session.current,
}));

vi.mock("@/app/lib/auth", () => ({
	getCurrentUserId: () => session.current?.user.id ?? null,
}));

vi.mock("@/app/lib/routeTracking", () => ({
	recordPathname: vi.fn(),
}));

vi.mock("@/app/lib/timezone", () => ({
	syncTimezoneOnce: vi.fn().mockResolvedValue(null),
}));

/** Both navs (desktop rail and mobile tab bar) must agree with the route. */
function navs() {
	return screen.getAllByRole("navigation", { name: "Main navigation" });
}

function renderShell() {
	return render(
		<AppShell>
			<p>content</p>
		</AppShell>,
	);
}

describe("AppShell navigation", () => {
	beforeEach(() => {
		pathname.current = "/repertoire/wizard";
		session.current = null;
		useAccountStore.setState({
			userId: null,
			accountsOwner: null,
			accounts: [],
			timezone: null,
		});
	});

	it("lists /repertoire once per nav and marks it current on its routes", () => {
		renderShell();

		const mainNavs = navs();
		expect(mainNavs).toHaveLength(2);
		for (const nav of mainNavs) {
			const links = within(nav).getAllByRole("link", { name: "Repertoire" });
			expect(links).toHaveLength(1);
			expect(links[0]).toHaveAttribute("href", "/repertoire");
			expect(links[0]).toHaveAttribute("aria-current", "page");
		}
	});

	it("marks only the matching route current on another page", () => {
		pathname.current = "/progress";
		renderShell();

		for (const nav of navs()) {
			expect(
				within(nav).getByRole("link", { name: "Repertoire" }),
			).not.toHaveAttribute("aria-current");
			expect(within(nav).getByRole("link", { name: "Progress" })).toHaveAttribute(
				"aria-current",
				"page",
			);
		}
	});

	it("hides the Admin link from a player", () => {
		renderShell();

		for (const nav of navs()) {
			expect(within(nav).queryByRole("link", { name: "Admin" })).toBeNull();
		}
	});

	it("offers Admin to an admin in both navs", () => {
		pathname.current = "/admin";
		session.current = {
			user: { id: "admin-1", username: "admin", role: "ADMIN" },
			token: "gml.admin-1.0.9999999999.sig",
			expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
		};
		renderShell();

		for (const nav of navs()) {
			const link = within(nav).getByRole("link", { name: "Admin" });
			expect(link).toHaveAttribute("href", "/admin");
			expect(link).toHaveAttribute("aria-current", "page");
		}
	});
});
