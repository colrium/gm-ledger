import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { UserDrawer } from "./UserDrawer";

const mocks = vi.hoisted(() => ({
	getUser: vi.fn(),
	restoreUser: vi.fn(),
}));

vi.mock("@/app/lib/admin", () => ({
	getUser: mocks.getUser,
	restoreUser: mocks.restoreUser,
}));

function detail(overrides: Record<string, unknown> = {}) {
	return {
		id: "user-2",
		username: "alex",
		email: "alex@example.com",
		name: "Alex",
		role: "USER",
		disabled: false,
		disabledReason: null,
		disabledAt: null,
		deletedAt: null,
		createdAt: "2026-11-01T10:00:00.000Z",
		lastLoginAt: "2026-12-05T09:00:00.000Z",
		accounts: [
			{
				id: "acc-1",
				platform: "CHESS_COM",
				username: "alex",
				gameCount: 3,
			},
		],
		games: 3,
		analyses: { total: 1, pending: 0, running: 0, completed: 1, failed: 0, cancelled: 0 },
		goals: { active: 1, completed: 0 },
		audit: [
			{
				id: "audit-1",
				actorId: "admin-1",
				actorUsername: "admin",
				action: "DISABLED",
				targetId: "user-2",
				targetUsername: "alex",
				details: { reason: "Chargeback" },
				createdAt: "2026-12-05T09:30:00.000Z",
			},
		],
		...overrides,
	};
}

describe("UserDrawer", () => {
	beforeEach(() => {
		mocks.getUser.mockReset();
		mocks.restoreUser.mockReset();
	});

	it("fetches the detail when it opens and renders counts and audit rows", async () => {
		mocks.getUser.mockResolvedValue(detail());
		render(
			<UserDrawer userId="user-2" onClose={vi.fn()} onRestored={vi.fn()} />,
		);

		expect(mocks.getUser).toHaveBeenCalledWith("user-2");
		expect(await screen.findByText("alex@example.com")).toBeInTheDocument();
		expect(screen.getByText(/3 games · 1 analyses/)).toBeInTheDocument();
		expect(screen.getByText("DISABLED")).toBeInTheDocument();
		expect(screen.getByText(/by admin/)).toBeInTheDocument();
	});

	it("restores an archived user and closes", async () => {
		mocks.getUser.mockResolvedValue(
			detail({ deletedAt: "2026-12-05T10:00:00.000Z" }),
		);
		mocks.restoreUser.mockResolvedValue({
			id: "user-2",
			username: "alex",
			email: null,
			name: null,
			role: "USER",
			disabled: false,
			gameCount: 3,
			createdAt: "2026-11-01T10:00:00.000Z",
		});
		const onClose = vi.fn();
		const onRestored = vi.fn();
		render(
			<UserDrawer
				userId="user-2"
				onClose={onClose}
				onRestored={onRestored}
			/>,
		);

		await userEvent.click(
			await screen.findByRole("button", { name: "Restore user" }),
		);

		await waitFor(() =>
			expect(mocks.restoreUser).toHaveBeenCalledWith("user-2"),
		);
		expect(onRestored).toHaveBeenCalledWith(
			expect.objectContaining({ id: "user-2" }),
		);
		expect(onClose).toHaveBeenCalled();
	});

	it("shows the backend's error instead of an empty drawer", async () => {
		mocks.getUser.mockRejectedValue(new Error("User user-2 not found"));
		render(
			<UserDrawer userId="user-2" onClose={vi.fn()} onRestored={vi.fn()} />,
		);

		expect(
			await screen.findByText("User user-2 not found"),
		).toBeInTheDocument();
	});
});
