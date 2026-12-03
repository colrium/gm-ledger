import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { useAccountStore } from "@/app/store/accountStore";
import { AppShell } from "./AppShell";

const pathname = { current: "/repertoire/wizard" };

vi.mock("next/navigation", () => ({
	usePathname: () => pathname.current,
}));

vi.mock("@/app/hooks/useBackendHealth", () => ({
	useBackendHealth: () => "online",
}));

vi.mock("@/app/hooks/useTheme", () => ({
	useTheme: () => ["dark", vi.fn()],
}));

vi.mock("@/app/lib/auth", () => ({
	getStoredSession: () => null,
	getCurrentUserId: () => null,
	clearStoredSession: vi.fn(),
}));

vi.mock("@/app/lib/routeTracking", () => ({
	recordPathname: vi.fn(),
}));

vi.mock("@/app/lib/timezone", () => ({
	syncTimezoneOnce: vi.fn().mockResolvedValue(null),
}));

// Signing in is not what this tests; the modal would open its own form.
vi.mock("@/app/components/shell/LoginModal", () => ({
	LoginModal: () => null,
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
});
