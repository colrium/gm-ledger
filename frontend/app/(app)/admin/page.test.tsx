import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AdminPage from "./page";

type Role = "USER" | "ADMIN";

type Session = {
	user: { id: string; username: string; role: Role };
	token: string;
	expiresAt: string;
};

const mocks = vi.hoisted(() => ({
	session: { current: null as Session | null },
	listUsers: vi.fn(),
	updateUser: vi.fn(),
	deleteUser: vi.fn(),
	getStats: vi.fn(),
}));

vi.mock("@/app/hooks/useSession", () => ({
	useSession: () => mocks.session.current,
}));

vi.mock("@/app/lib/invites", () => ({
	listInvites: vi.fn().mockResolvedValue({ data: [] }),
	createInvite: vi.fn(),
	revokeInvite: vi.fn(),
}));

vi.mock("@/app/lib/admin", () => ({
	listUsers: mocks.listUsers,
	updateUser: mocks.updateUser,
	deleteUser: mocks.deleteUser,
	getStats: mocks.getStats,
}));

function user(overrides: Record<string, unknown> = {}) {
	return {
		id: "user-1",
		username: "club-player",
		email: null,
		name: null,
		role: "USER" as Role,
		disabled: false,
		gameCount: 3,
		createdAt: "2026-12-01T10:00:00.000Z",
		...overrides,
	};
}

function signIn(role: Role) {
	mocks.session.current = {
		user: { id: "admin-1", username: "admin", role },
		token: "gml.admin-1.0.9999999999.sig",
		expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
	};
}

describe("admin page", () => {
	beforeEach(() => {
		mocks.session.current = null;
		mocks.listUsers.mockReset();
		mocks.updateUser.mockReset();
		mocks.deleteUser.mockReset();
		mocks.getStats.mockReset();
		mocks.getStats.mockResolvedValue({
			total: 2,
			active: 2,
			disabled: 0,
			archived: 0,
			admins: 1,
			signupsLast7Days: 2,
			signupsLast30Days: 2,
		});
	});

	it("refuses a player without asking the API", () => {
		signIn("USER");
		render(<AdminPage />);

		expect(screen.getByText("Admins only")).toBeInTheDocument();
		expect(mocks.listUsers).not.toHaveBeenCalled();
	});

	it("lists users, disables the own row and promotes a player", async () => {
		signIn("ADMIN");
		mocks.listUsers.mockResolvedValue({
			data: [
				user({ id: "admin-1", username: "admin", role: "ADMIN" }),
				user({ id: "user-2", username: "verify-signup-1205" }),
			],
			nextCursor: null,
		});
		mocks.updateUser.mockResolvedValue(
			user({ id: "user-2", username: "verify-signup-1205", role: "ADMIN" }),
		);

		render(<AdminPage />);

		const ownRow = await screen.findByTestId("admin-user-admin-1");
		expect(
			within(ownRow).getByRole("button", { name: "Make player" }),
		).toBeDisabled();

		const row = screen.getByTestId("admin-user-user-2");
		await userEvent.click(
			within(row).getByRole("button", { name: "Make admin" }),
		);

		expect(mocks.updateUser).toHaveBeenCalledWith("user-2", {
			role: "ADMIN",
		});
		expect(
			await within(row).findByRole("button", { name: "Make player" }),
		).toBeInTheDocument();
	});

	it("searches from the first page as you type", async () => {
		signIn("ADMIN");
		mocks.listUsers.mockResolvedValue({
			data: [user({ id: "user-2", username: "verify-signup-1205" })],
			nextCursor: null,
		});

		render(<AdminPage />);
		await screen.findByTestId("admin-user-user-2");

		const search = screen.getByLabelText("Search users");
		await userEvent.type(search, "verify");

		await waitFor(
			() =>
				expect(mocks.listUsers).toHaveBeenLastCalledWith({
					query: "verify",
					role: undefined,
					status: "all",
				}),
			{ timeout: 3000 },
		);
	});

	it("resets a fresh first page when a filter changes", async () => {
		signIn("ADMIN");
		mocks.listUsers.mockResolvedValue({
			data: [user({ id: "user-2", username: "verify-signup-1205" })],
			nextCursor: null,
		});

		render(<AdminPage />);
		await screen.findByTestId("admin-user-user-2");

		await userEvent.selectOptions(
			screen.getByLabelText("Filter by role"),
			"ADMIN",
		);
		await waitFor(
			() =>
				expect(mocks.listUsers).toHaveBeenLastCalledWith({
					query: undefined,
					role: "ADMIN",
					status: "all",
				}),
			{ timeout: 3000 },
		);

		await userEvent.selectOptions(
			screen.getByLabelText("Filter by status"),
			"disabled",
		);
		await waitFor(
			() =>
				expect(mocks.listUsers).toHaveBeenLastCalledWith({
					query: undefined,
					role: "ADMIN",
					status: "disabled",
				}),
			{ timeout: 3000 },
		);
	});

	it("shows real counts and hides the header when the call fails", async () => {
		signIn("ADMIN");
		mocks.listUsers.mockResolvedValue({ data: [user()], nextCursor: null });
		mocks.getStats.mockResolvedValue({
			total: 7,
			active: 6,
			disabled: 1,
			archived: 1,
			admins: 2,
			signupsLast7Days: 3,
			signupsLast30Days: 7,
		});

		const { unmount } = render(<AdminPage />);
		const counts = await screen.findByLabelText("User counts");
		expect(within(counts).getByText("7")).toBeInTheDocument();
		expect(within(counts).getByText("6")).toBeInTheDocument();

		unmount();
		mocks.getStats.mockRejectedValue(new Error("stats are down"));
		render(<AdminPage />);
		await screen.findByTestId("admin-user-user-1");
		await waitFor(() =>
			expect(screen.queryByLabelText("User counts")).not.toBeInTheDocument(),
		);
	});

	it("collects selected rows and disables them in one pass", async () => {
		signIn("ADMIN");
		mocks.listUsers.mockResolvedValue({
			data: [
				user({ id: "user-1", username: "alex" }),
				user({ id: "user-2", username: "blair" }),
			],
			nextCursor: null,
		});
		mocks.updateUser.mockImplementation((id: string) =>
			Promise.resolve(user({ id, disabled: true })),
		);

		render(<AdminPage />);
		await screen.findByTestId("admin-user-user-1");
		await userEvent.click(screen.getByLabelText("Select alex"));
		await userEvent.click(screen.getByLabelText("Select blair"));
		const bulk = screen.getByTestId("admin-bulk-bar");
		expect(within(bulk).getByText("2 selected")).toBeInTheDocument();

		await userEvent.click(
			within(bulk).getByRole("button", { name: "Disable" }),
		);

		await waitFor(() => {
			expect(mocks.updateUser).toHaveBeenCalledWith("user-1", {
				disabled: true,
			});
			expect(mocks.updateUser).toHaveBeenCalledWith("user-2", {
				disabled: true,
			});
		});
	});

	it("deletes only after the exact handle is typed", async () => {
		signIn("ADMIN");
		mocks.listUsers.mockResolvedValue({
			data: [user({ id: "user-2", username: "verify-signup-1205" })],
			nextCursor: null,
		});
		mocks.deleteUser.mockResolvedValue({ deleted: true });

		render(<AdminPage />);
		const row = await screen.findByTestId("admin-user-user-2");
		await userEvent.click(
			within(row).getByRole("button", { name: "Delete" }),
		);

		const dialog = await screen.findByRole("dialog", {
			name: "Delete verify-signup-1205?",
		});
		const confirm = within(dialog).getByRole("button", { name: "Delete" });
		expect(confirm).toBeDisabled();

		const handle = within(dialog).getByRole("textbox");
		await userEvent.type(handle, "wrong-name");
		expect(confirm).toBeDisabled();
		await userEvent.clear(handle);
		await userEvent.type(handle, "verify-signup-1205");
		expect(confirm).toBeEnabled();

		await userEvent.click(confirm);
		await waitFor(() =>
			expect(mocks.deleteUser).toHaveBeenCalledWith(
				"user-2",
				"verify-signup-1205",
			),
		);
		await waitFor(() =>
			expect(
				screen.queryByTestId("admin-user-user-2"),
			).not.toBeInTheDocument(),
		);
	});
});
