import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ForgotPasswordPage from "./page";

const mocks = vi.hoisted(() => ({
	replace: vi.fn(),
	getStoredSession: vi.fn(),
	recover: vi.fn(),
}));

vi.mock("next/navigation", () => ({
	useRouter: () => ({ replace: mocks.replace }),
}));

vi.mock("@/app/hooks/useSession", () => ({
	useSession: mocks.getStoredSession,
}));

vi.mock("@/app/lib/auth", () => ({
	recover: mocks.recover,
}));

const SESSION = {
	user: {
		id: "user-1",
		username: "club-player",
		email: null,
		name: null,
		timezone: "UTC",
	},
	token: "gml.user-1.2.9999999999.sig",
	expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
};

describe("forgot password page", () => {
	beforeEach(() => {
		mocks.replace.mockReset();
		mocks.getStoredSession.mockReset();
		mocks.recover.mockReset();
		mocks.getStoredSession.mockReturnValue(null);
		mocks.recover.mockResolvedValue(SESSION);
	});

	it("resets the password with a recovery code and signs in", async () => {
		const user = userEvent.setup();
		render(<ForgotPasswordPage />);

		await user.type(screen.getByLabelText("Username"), "club-player");
		await user.type(screen.getByLabelText("New password"), "new-password-1");
		await user.type(screen.getByLabelText("Recovery code"), "k7m2qp4xzr");
		await user.click(
			screen.getByRole("button", { name: "Reset and sign in" }),
		);

		await waitFor(() =>
			expect(mocks.recover).toHaveBeenCalledWith({
				username: "club-player",
				code: "K7M2QP4XZR",
				newPassword: "new-password-1",
			}),
		);
		expect(mocks.replace).toHaveBeenCalledWith("/");
	});

	it("shows why a code was refused", async () => {
		mocks.recover.mockRejectedValue(
			new Error("That recovery code is invalid or has expired."),
		);
		const user = userEvent.setup();
		render(<ForgotPasswordPage />);

		await user.type(screen.getByLabelText("Username"), "club-player");
		await user.type(screen.getByLabelText("New password"), "new-password-1");
		await user.type(screen.getByLabelText("Recovery code"), "K7M2QP4XZR");
		await user.click(
			screen.getByRole("button", { name: "Reset and sign in" }),
		);

		expect(
			await screen.findByText("That recovery code is invalid or has expired."),
		).toBeInTheDocument();
		expect(mocks.replace).not.toHaveBeenCalled();
	});
});
