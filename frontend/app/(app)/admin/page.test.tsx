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
}));

vi.mock("@/app/hooks/useSession", () => ({
	useSession: () => mocks.session.current,
}));

vi.mock("@/app/lib/admin", () => ({
	listUsers: mocks.listUsers,
	updateUser: mocks.updateUser,
	deleteUser: mocks.deleteUser,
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
			() => expect(mocks.listUsers).toHaveBeenLastCalledWith({ query: "verify" }),
			{ timeout: 3000 },
		);
	});
});
