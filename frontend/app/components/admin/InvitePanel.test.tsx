import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { InvitePanel } from "./InvitePanel";

const mocks = vi.hoisted(() => ({
	listInvites: vi.fn(),
	createInvite: vi.fn(),
	revokeInvite: vi.fn(),
}));

vi.mock("@/app/lib/invites", () => ({
	listInvites: mocks.listInvites,
	createInvite: mocks.createInvite,
	revokeInvite: mocks.revokeInvite,
}));

function invite(overrides: Record<string, unknown> = {}) {
	return {
		id: "invite-1",
		code: "K7M2QP4XZR9A",
		note: "for Alex",
		usedAt: null,
		createdAt: "2026-12-05T10:00:00.000Z",
		createdBy: "admin",
		usedBy: null,
		...overrides,
	};
}

describe("InvitePanel", () => {
	beforeEach(() => {
		mocks.listInvites.mockReset();
		mocks.createInvite.mockReset();
		mocks.revokeInvite.mockReset();
		mocks.listInvites.mockResolvedValue({ data: [invite()] });
		Object.defineProperty(navigator, "clipboard", {
			value: { writeText: vi.fn().mockResolvedValue(undefined) },
			configurable: true,
		});
	});

	it("lists the newest invites and revokes an unused one", async () => {
		mocks.revokeInvite.mockResolvedValue({ deleted: true });
		const user = userEvent.setup();
		render(<InvitePanel />);

		expect(await screen.findByText("K7M2QP4XZR9A")).toBeInTheDocument();
		expect(screen.getByText(/for Alex/)).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Revoke" }));

		expect(mocks.revokeInvite).toHaveBeenCalledWith("invite-1");
		await waitFor(() =>
			expect(screen.queryByText("K7M2QP4XZR9A")).not.toBeInTheDocument(),
		);
	});

	it("creates with the note and copies the code", async () => {
		mocks.createInvite.mockResolvedValue(
			invite({ id: "invite-2", code: "B7M2QP4XZR9A", note: "for Blair" }),
		);
		const user = userEvent.setup();
		render(<InvitePanel />);
		await screen.findByText("K7M2QP4XZR9A");

		await user.type(screen.getByLabelText("Invite note"), "for Blair");
		await user.click(screen.getByRole("button", { name: "Create invite" }));

		expect(mocks.createInvite).toHaveBeenCalledWith("for Blair");
		const row = await screen.findByText("B7M2QP4XZR9A");
		expect(row).toBeInTheDocument();
		const item = row.closest("li");
		if (!item) throw new Error("the new invite has no row");
		await user.click(within(item).getByRole("button", { name: "Copy" }));
		expect(
			await within(item).findByRole("button", { name: "Copied" }),
		).toBeInTheDocument();
	});

	it("shows a used code without a revoke button", async () => {
		mocks.listInvites.mockResolvedValue({
			data: [
				invite({
					usedAt: "2026-12-05T11:00:00.000Z",
					usedBy: "alex",
				}),
			],
		});
		render(<InvitePanel />);

		expect(await screen.findByText("Used by alex")).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Revoke" }),
		).not.toBeInTheDocument();
	});
});
