import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SignupPage from "./page";

const mocks = vi.hoisted(() => ({
	replace: vi.fn(),
	getStoredSession: vi.fn(),
	register: vi.fn(),
	getAuthConfig: vi.fn(),
}));

vi.mock("next/navigation", () => ({
	useRouter: () => ({ replace: mocks.replace }),
}));

vi.mock("@/app/hooks/useSession", () => ({
	useSession: mocks.getStoredSession,
}));

vi.mock("@/app/lib/auth", () => ({
	register: mocks.register,
	getAuthConfig: mocks.getAuthConfig,
}));

const SESSION = {
	user: {
		id: "user-2",
		username: "new-player",
		email: null,
		name: null,
		timezone: "UTC",
	},
	token: "gml.user-2.1.9999999999.sig",
	expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
};

describe("signup page", () => {
	beforeEach(() => {
		mocks.replace.mockReset();
		mocks.getStoredSession.mockReset();
		mocks.register.mockReset();
		mocks.getAuthConfig.mockReset();
		mocks.getAuthConfig.mockResolvedValue({
			registrationMode: "open",
			adminMfaRequired: false,
		});
		mocks.getStoredSession.mockReturnValue(null);
		mocks.register.mockResolvedValue(SESSION);
	});

	it("creates the account and opens the app", async () => {
		const user = userEvent.setup();
		render(<SignupPage />);

		await user.type(screen.getByLabelText("Username"), "new-player");
		await user.type(screen.getByLabelText("Password"), "new-password-1");
		await user.click(screen.getByRole("button", { name: "Create account" }));

		await waitFor(() =>
			expect(mocks.register).toHaveBeenCalledWith({
				username: "new-player",
				password: "new-password-1",
			}),
		);
		expect(mocks.replace).toHaveBeenCalledWith("/");
	});

	it("asks for and sends the invite code only in invite mode", async () => {
		mocks.getAuthConfig.mockResolvedValue({
			registrationMode: "invite",
			adminMfaRequired: false,
		});
		const user = userEvent.setup();
		render(<SignupPage />);

		await user.type(screen.getByLabelText("Username"), "new-player");
		await user.type(screen.getByLabelText("Password"), "new-password-1");
		const invite = await screen.findByLabelText("Invite code");
		await user.type(invite, "K7M2QP4XZR9A");
		await user.click(screen.getByRole("button", { name: "Create account" }));

		await waitFor(() =>
			expect(mocks.register).toHaveBeenCalledWith({
				username: "new-player",
				password: "new-password-1",
				invite: "K7M2QP4XZR9A",
			}),
		);
	});

	it("refuses a short password without calling the backend", async () => {
		const user = userEvent.setup();
		render(<SignupPage />);

		await user.type(screen.getByLabelText("Username"), "new-player");
		await user.type(screen.getByLabelText("Password"), "short");
		await user.click(screen.getByRole("button", { name: "Create account" }));

		expect(
			await screen.findByText("Passwords need at least 8 characters."),
		).toBeInTheDocument();
		expect(mocks.register).not.toHaveBeenCalled();
	});
});
