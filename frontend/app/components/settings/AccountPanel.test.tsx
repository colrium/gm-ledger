import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AccountPanel } from "./AccountPanel";

const mocks = vi.hoisted(() => ({
	getStoredSession: vi.fn(),
	updateProfile: vi.fn(),
	changePassword: vi.fn(),
	issueRecoveryCode: vi.fn(),
	clearStoredSession: vi.fn(),
	getMe: vi.fn(),
	replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
	useRouter: () => ({ replace: mocks.replace }),
}));

vi.mock("@/app/hooks/useSession", () => ({
	useSession: mocks.getStoredSession,
}));

vi.mock("@/app/lib/auth", () => ({
	getMe: mocks.getMe,
	updateProfile: mocks.updateProfile,
	changePassword: mocks.changePassword,
	issueRecoveryCode: mocks.issueRecoveryCode,
	clearStoredSession: mocks.clearStoredSession,
}));

const SESSION = {
	user: {
		id: "user-1",
		username: "club-player",
		email: "old@example.com",
		name: "Old Name",
		timezone: "UTC",
	},
	token: "gml.user-1.0.9999999999.sig",
	expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
};


describe("AccountPanel", () => {
	beforeEach(() => {
		mocks.getStoredSession.mockReset();
		mocks.updateProfile.mockReset();
		mocks.changePassword.mockReset();
		mocks.issueRecoveryCode.mockReset();
		mocks.clearStoredSession.mockReset();
		mocks.replace.mockReset();
		mocks.getStoredSession.mockReturnValue(SESSION);
		mocks.getMe.mockReset();
		mocks.getMe.mockResolvedValue(SESSION.user);
		// userEvent owns the clipboard stub; spy on the one it installs.
		Object.defineProperty(navigator, "clipboard", {
			value: { writeText: vi.fn().mockResolvedValue(undefined) },
			configurable: true,
		});
	});

	it("asks to sign in when there is no session", () => {
		mocks.getStoredSession.mockReturnValue(null);
		render(<AccountPanel />);

		expect(
			screen.getByRole("link", { name: "Sign in" }),
		).toHaveAttribute("href", "/login");
	});

	it("signs out, clearing the session before leaving for the login page", async () => {
		const user = userEvent.setup();
		render(<AccountPanel />);

		await user.click(screen.getByRole("button", { name: "Sign out" }));

		expect(mocks.clearStoredSession).toHaveBeenCalled();
		expect(mocks.replace).toHaveBeenCalledWith("/login");
	});

	it("saves the display name and reports it", async () => {
		mocks.updateProfile.mockResolvedValue({
			...SESSION.user,
			name: "New Name",
		});
		const user = userEvent.setup();
		render(<AccountPanel />);

		const name = await screen.findByLabelText("Display name");
		await user.clear(name);
		await user.type(name, "New Name");
		await user.click(screen.getByRole("button", { name: "Save profile" }));

		expect(mocks.updateProfile).toHaveBeenCalledWith({
			name: "New Name",
			email: "old@example.com",
		});
		expect(await screen.findByText("Profile saved.")).toBeInTheDocument();
	});

	it("shows the backend's reason for a wrong current password", async () => {
		mocks.changePassword.mockRejectedValue(
			new Error("Current password is incorrect."),
		);
		const user = userEvent.setup();
		render(<AccountPanel />);

		await user.type(
			await screen.findByLabelText("Current password"),
			"wrong-password",
		);
		await user.type(screen.getByLabelText("New password"), "new-password-1");
		await user.click(screen.getByRole("button", { name: "Change password" }));

		expect(
			await screen.findByText("Current password is incorrect."),
		).toBeInTheDocument();
		expect(mocks.changePassword).toHaveBeenCalledWith(
			"wrong-password",
			"new-password-1",
		);
	});

	it("issues a recovery code and copies it", async () => {
		mocks.issueRecoveryCode.mockResolvedValue({
			code: "K7M2QP4XZR",
			expiresAt: new Date(Date.now() + 1_800_000).toISOString(),
		});
		const user = userEvent.setup();
		const writeText = vi.spyOn(navigator.clipboard, "writeText");
		render(<AccountPanel />);

		await user.click(
			await screen.findByRole("button", { name: "Get a recovery code" }),
		);
		expect(await screen.findByText("K7M2QP4XZR")).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Copy" }));
		expect(writeText).toHaveBeenCalledWith("K7M2QP4XZR");
		expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
	});
});

describe("AccountPanel state from the server", () => {
	beforeEach(() => {
		mocks.getStoredSession.mockReset();
		mocks.getMe.mockReset();
		mocks.getStoredSession.mockReturnValue(SESSION);
	});

	it("shows the backend's reason for a disabled or archived account", async () => {
		mocks.getMe.mockRejectedValue(
			new Error("This account has been disabled: Chargeback."),
		);
		render(<AccountPanel />);

		expect(
			await screen.findByText("This account has been disabled: Chargeback."),
		).toBeInTheDocument();
	});
});
