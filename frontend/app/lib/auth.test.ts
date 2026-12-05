import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	changePassword,
	getStoredSession,
	recover,
	updateProfile,
	userIdFromToken,
} from "./auth";

const STORAGE_KEY = "gml-auth";
const BASE = "http://localhost:3001";

function session(overrides: Record<string, unknown> = {}) {
	return {
		user: {
			id: "user-1",
			username: "club-player",
			email: "old@example.com",
			name: "Old Name",
			timezone: "UTC",
		},
		token: "gml.user-1.0.9999999999.sig",
		expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
		...overrides,
	};
}

function reply(body: unknown, status = 200) {
	return {
		ok: status >= 200 && status < 300,
		status,
		json: async () => body,
	} as unknown as Response;
}

const fetchMock = vi.fn();

beforeEach(() => {
	fetchMock.mockReset();
	vi.stubGlobal("fetch", fetchMock);
	window.localStorage.clear();
	window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session()));
});

describe("userIdFromToken", () => {
	it("reads both the versioned and the plain token shapes", () => {
		expect(userIdFromToken("gml.user-1.3.1700000000.sig")).toBe("user-1");
		expect(userIdFromToken("gml.user-1.1700000000.sig")).toBe("user-1");
	});

	it("refuses anything else", () => {
		expect(userIdFromToken("gml.user-1.sig")).toBeNull();
		expect(userIdFromToken("other.user-1.0.1700000000.sig")).toBeNull();
		expect(userIdFromToken("")).toBeNull();
	});
});

describe("updateProfile", () => {
	it("sends the change and updates the stored session's user", async () => {
		fetchMock.mockResolvedValue(
			reply({
				id: "user-1",
				username: "club-player",
				email: "new@example.com",
				name: "New Name",
				timezone: "UTC",
			}),
		);

		const user = await updateProfile({ name: "New Name" });

		expect(fetchMock).toHaveBeenCalledWith(
			`${BASE}/api/auth/profile`,
			expect.objectContaining({
				method: "PATCH",
				headers: expect.objectContaining({
					Authorization: "Bearer gml.user-1.0.9999999999.sig",
				}),
			}),
		);
		expect(user.name).toBe("New Name");
		const stored = getStoredSession();
		expect(stored?.user.name).toBe("New Name");
		expect(stored?.user.email).toBe("new@example.com");
		// The token is not rotated by a profile edit.
		expect(stored?.token).toBe("gml.user-1.0.9999999999.sig");
	});
});

describe("changePassword", () => {
	it("stores the session the backend issued for the new version", async () => {
		const next = session({ token: "gml.user-1.1.9999999999.sig" });
		fetchMock.mockResolvedValue(reply(next));

		await changePassword("old-password", "new-password-1");

		expect(fetchMock).toHaveBeenCalledWith(
			`${BASE}/api/auth/password`,
			expect.objectContaining({ method: "PATCH" }),
		);
		expect(getStoredSession()?.token).toBe("gml.user-1.1.9999999999.sig");
	});
});

describe("recover", () => {
	it("posts without a bearer header and signs the caller in", async () => {
		const next = session({
			user: { id: "user-1", username: "club-player", email: null, name: null },
			token: "gml.user-1.1.9999999999.sig",
		});
		fetchMock.mockResolvedValue(reply(next));

		await recover({
			username: "club-player",
			code: "K7M2QP4XZR",
			newPassword: "new-password-1",
		});

		const init = fetchMock.mock.calls[0][1] as {
			headers: Record<string, string>;
		};
		expect(init.headers.Authorization).toBeUndefined();
		expect(getStoredSession()?.token).toBe("gml.user-1.1.9999999999.sig");
	});

	it("surfaces the backend's message for a bad code", async () => {
		fetchMock.mockResolvedValue(
			reply({ message: "That recovery code is invalid or has expired." }, 401),
		);

		await expect(
			recover({
				username: "club-player",
				code: "K7M2QP4XZR",
				newPassword: "new-password-1",
			}),
		).rejects.toThrow("That recovery code is invalid or has expired.");
		expect(getStoredSession()?.token).toBe("gml.user-1.0.9999999999.sig");
	});
});
