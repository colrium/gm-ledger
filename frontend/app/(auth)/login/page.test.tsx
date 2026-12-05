import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import LoginPage from "./page";

const mocks = vi.hoisted(() => ({
	replace: vi.fn(),
	getStoredSession: vi.fn(),
	login: vi.fn(),
}));

vi.mock("next/navigation", () => ({
	useRouter: () => ({ replace: mocks.replace }),
}));

vi.mock("@/app/hooks/useSession", () => ({
	useSession: mocks.getStoredSession,
}));

vi.mock("@/app/lib/auth", () => ({
	login: mocks.login,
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

describe("login page", () => {
	beforeEach(() => {
		mocks.replace.mockReset();
		mocks.getStoredSession.mockReset();
		mocks.login.mockReset();
		mocks.getStoredSession.mockReturnValue(null);
		mocks.login.mockResolvedValue(SESSION);
	});

	it("signs in with the username and password and opens the app", async () => {
		const user = userEvent.setup();
		render(<LoginPage />);

		await user.type(screen.getByLabelText("Username"), "club-player");
		await user.type(screen.getByLabelText("Password"), "dev-password");
		await user.click(screen.getByRole("button", { name: "Sign in" }));

		await waitFor(() =>
			expect(mocks.login).toHaveBeenCalledWith("club-player", "dev-password"),
		);
		expect(mocks.replace).toHaveBeenCalledWith("/");
	});

	it("shows why the backend refused the sign-in", async () => {
		mocks.login.mockRejectedValue(new Error("Invalid username or password."));
		const user = userEvent.setup();
		render(<LoginPage />);

		await user.type(screen.getByLabelText("Username"), "club-player");
		await user.type(screen.getByLabelText("Password"), "wrong-password");
		await user.click(screen.getByRole("button", { name: "Sign in" }));

		expect(
			await screen.findByText("Invalid username or password."),
		).toBeInTheDocument();
		expect(mocks.replace).not.toHaveBeenCalled();
	});

	it("links to the signup and recovery pages", () => {
		render(<LoginPage />);

		expect(screen.getByRole("link", { name: "Create an account" })).toHaveAttribute(
			"href",
			"/signup",
		);
		expect(screen.getByRole("link", { name: "Forgot password?" })).toHaveAttribute(
			"href",
			"/forgot-password",
		);
	});
});
