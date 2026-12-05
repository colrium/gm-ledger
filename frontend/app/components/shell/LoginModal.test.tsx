import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LoginModal } from "./LoginModal";

const mocks = vi.hoisted(() => ({
	getStoredSession: vi.fn(),
	clearStoredSession: vi.fn(),
	login: vi.fn(),
	register: vi.fn(),
	recover: vi.fn(),
}));

vi.mock("@/app/lib/auth", () => ({
	getStoredSession: mocks.getStoredSession,
	clearStoredSession: mocks.clearStoredSession,
	login: mocks.login,
	register: mocks.register,
	recover: mocks.recover,
}));

const NEXT_SESSION = {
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

describe("LoginModal recovery", () => {
	beforeEach(() => {
		mocks.getStoredSession.mockReset();
		mocks.login.mockReset();
		mocks.register.mockReset();
		mocks.recover.mockReset();
		mocks.getStoredSession.mockReturnValue(null);
		mocks.recover.mockResolvedValue(NEXT_SESSION);
	});

	it("resets the password with a recovery code and signs in", async () => {
		const onSession = vi.fn();
		const onClose = vi.fn();
		const user = userEvent.setup();
		render(
			<LoginModal open onClose={onClose} onSession={onSession} />,
		);

		await user.click(screen.getByRole("button", { name: "Forgot password?" }));
		await user.type(screen.getByLabelText("Username"), "club-player");
		await user.type(screen.getByLabelText("New password"), "new-password-1");
		await user.type(screen.getByLabelText("Recovery code"), "k7m2qp4xzr");
		await user.click(screen.getByRole("button", { name: "Reset and sign in" }));

		await waitFor(() =>
			expect(mocks.recover).toHaveBeenCalledWith({
				username: "club-player",
				code: "K7M2QP4XZR",
				newPassword: "new-password-1",
			}),
		);
		expect(onSession).toHaveBeenCalledWith(NEXT_SESSION);
		expect(onClose).toHaveBeenCalled();
		expect(mocks.login).not.toHaveBeenCalled();
	});

	it("shows why a code was refused", async () => {
		mocks.recover.mockRejectedValue(
			new Error("That recovery code is invalid or has expired."),
		);
		const user = userEvent.setup();
		render(<LoginModal open onClose={vi.fn()} onSession={vi.fn()} />);

		await user.click(screen.getByRole("button", { name: "Forgot password?" }));
		await user.type(screen.getByLabelText("Username"), "club-player");
		await user.type(screen.getByLabelText("New password"), "new-password-1");
		await user.type(screen.getByLabelText("Recovery code"), "K7M2QP4XZR");
		await user.click(screen.getByRole("button", { name: "Reset and sign in" }));

		expect(
			await screen.findByText("That recovery code is invalid or has expired."),
		).toBeInTheDocument();
	});
});
