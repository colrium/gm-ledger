import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import AppLayout from "./layout";

const mocks = vi.hoisted(() => ({
	replace: vi.fn(),
	getStoredSession: vi.fn(),
}));

vi.mock("next/navigation", () => ({
	useRouter: () => ({ replace: mocks.replace }),
	usePathname: () => "/library",
}));

vi.mock("@/app/hooks/useSession", () => ({
	useSession: mocks.getStoredSession,
}));

// The shell itself has its own tests; the gate only needs its children.
vi.mock("@/app/components/shell/AppShell", () => ({
	AppShell: ({ children }: { children: React.ReactNode }) => (
		<div data-testid="app-shell">{children}</div>
	),
}));

const SESSION = {
	user: {
		id: "user-1",
		username: "club-player",
		email: null,
		name: null,
		timezone: "UTC",
	},
	token: "gml.user-1.1.9999999999.sig",
	expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
};

describe("signed-in route gate", () => {
	beforeEach(() => {
		mocks.replace.mockReset();
		mocks.getStoredSession.mockReset();
	});

	it("sends a visitor without a session to the login page", async () => {
		mocks.getStoredSession.mockReturnValue(null);

		render(
			<AppLayout>
				<p>library</p>
			</AppLayout>,
		);

		await waitFor(() =>
			expect(mocks.replace).toHaveBeenCalledWith("/login?next=%2Flibrary"),
		);
		expect(screen.queryByText("library")).not.toBeInTheDocument();
	});

	it("renders the shell and the page for a signed-in visitor", async () => {
		mocks.getStoredSession.mockReturnValue(SESSION);

		render(
			<AppLayout>
				<p>library</p>
			</AppLayout>,
		);

		expect(await screen.findByText("library")).toBeInTheDocument();
		expect(screen.getByTestId("app-shell")).toBeInTheDocument();
		expect(mocks.replace).not.toHaveBeenCalled();
	});
});
