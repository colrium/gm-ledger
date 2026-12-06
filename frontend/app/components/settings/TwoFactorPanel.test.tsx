import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TwoFactorPanel } from "./TwoFactorPanel";

const mocks = vi.hoisted(() => ({
	startTwoFactor: vi.fn(),
	confirmTwoFactor: vi.fn(),
	disableTwoFactor: vi.fn(),
}));

vi.mock("@/app/lib/twoFactor", () => ({
	startTwoFactor: mocks.startTwoFactor,
	confirmTwoFactor: mocks.confirmTwoFactor,
	disableTwoFactor: mocks.disableTwoFactor,
}));

describe("TwoFactorPanel", () => {
	beforeEach(() => {
		mocks.startTwoFactor.mockReset();
		mocks.confirmTwoFactor.mockReset();
		mocks.disableTwoFactor.mockReset();
	});

	it("shows the secret once, then the recovery codes once", async () => {
		mocks.startTwoFactor.mockResolvedValue({
			secret: "JBSWY3DPEHPK3PXP",
			otpauthUrl: "otpauth://totp/GML:admin?secret=JBSWY3DPEHPK3PXP",
		});
		mocks.confirmTwoFactor.mockResolvedValue({
			recoveryCodes: ["AAAAAAAAAA", "BBBBBBBBBB"],
		});
		const onEnabledChange = vi.fn();
		const user = userEvent.setup();
		render(
			<TwoFactorPanel enabled={false} onEnabledChange={onEnabledChange} />,
		);

		await user.click(screen.getByRole("button", { name: "Set up two-factor" }));
		expect(await screen.findByText("JBSWY3DPEHPK3PXP")).toBeInTheDocument();
		expect(screen.queryByText("AAAAAAAAAA")).not.toBeInTheDocument();

		await user.type(screen.getByLabelText("First code"), "123456");
		await user.click(
			screen.getByRole("button", { name: "Confirm two-factor" }),
		);

		expect(mocks.confirmTwoFactor).toHaveBeenCalledWith("123456");
		expect(await screen.findByText(/AAAAAAAAAA/)).toBeInTheDocument();
		expect(screen.queryByText("JBSWY3DPEHPK3PXP")).not.toBeInTheDocument();
		expect(onEnabledChange).toHaveBeenCalledWith(true);
	});

	it("waits for six digits before confirming", async () => {
		mocks.startTwoFactor.mockResolvedValue({
			secret: "JBSWY3DPEHPK3PXP",
			otpauthUrl: "otpauth://totp/GML:admin?secret=JBSWY3DPEHPK3PXP",
		});
		const user = userEvent.setup();
		render(<TwoFactorPanel enabled={false} onEnabledChange={vi.fn()} />);

		await user.click(screen.getByRole("button", { name: "Set up two-factor" }));
		await screen.findByText("JBSWY3DPEHPK3PXP");
		expect(
			screen.getByRole("button", { name: "Confirm two-factor" }),
		).toBeDisabled();

		await user.type(screen.getByLabelText("First code"), "123456");
		expect(
			screen.getByRole("button", { name: "Confirm two-factor" }),
		).toBeEnabled();
	});

	it("turns it off with the password and a code", async () => {
		mocks.disableTwoFactor.mockResolvedValue({ enabled: false });
		const onEnabledChange = vi.fn();
		const user = userEvent.setup();
		render(
			<TwoFactorPanel enabled={true} onEnabledChange={onEnabledChange} />,
		);

		await user.type(screen.getByLabelText("Password"), "hunter2-hunter2");
		await user.type(screen.getByLabelText("Authentication code"), "123456");
		await user.click(
			screen.getByRole("button", { name: "Turn off two-factor" }),
		);

		await waitFor(() =>
			expect(mocks.disableTwoFactor).toHaveBeenCalledWith(
				"hunter2-hunter2",
				"123456",
			),
		);
		expect(onEnabledChange).toHaveBeenCalledWith(false);
	});
});
