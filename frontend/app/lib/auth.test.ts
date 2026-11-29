import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearStoredSession, getStoredSession, login, register } from "./auth";

const SESSION = {
	user: { id: "user-1", username: "club-player", email: null },
	token: "gml.user-1.9999999999.deadbeef",
	expiresAt: new Date(Date.now() + 60_000).toISOString(),
};

function mockFetch(payload: unknown, ok = true, status = 200) {
	const fn = vi.fn().mockResolvedValue({
		ok,
		status,
		json: async () => payload,
	});
	vi.stubGlobal("fetch", fn);
	return fn;
}

describe("auth client", () => {
	beforeEach(() => {
		window.localStorage.clear();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		clearStoredSession();
	});

	it("signs in with a username and password and stores the session", async () => {
		const fetchMock = mockFetch(SESSION);

		const session = await login("club-player", "hunter2-hunter2");

		const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(url).toContain("/api/auth/login");
		expect(JSON.parse(String(init.body))).toEqual({
			username: "club-player",
			password: "hunter2-hunter2",
		});
		expect(session.user.username).toBe("club-player");
		expect(getStoredSession()?.token).toBe(SESSION.token);
	});

	it("registers with a username, password and optional email", async () => {
		const fetchMock = mockFetch(SESSION);

		await register({
			username: "club-player",
			password: "hunter2-hunter2",
			email: "player@example.com",
		});

		const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(url).toContain("/api/auth/register");
		expect(JSON.parse(String(init.body))).toEqual({
			username: "club-player",
			password: "hunter2-hunter2",
			email: "player@example.com",
		});
	});

	it("surfaces the backend's message and stores nothing on failure", async () => {
		mockFetch({ message: "Wrong username or password." }, false, 401);

		await expect(login("club-player", "nope")).rejects.toThrow(
			"Wrong username or password.",
		);
		expect(getStoredSession()).toBeNull();
	});

	it("rejects a response without a token", async () => {
		mockFetch({ user: { id: "user-1" }, expiresAt: SESSION.expiresAt });

		await expect(login("club-player", "hunter2-hunter2")).rejects.toThrow(
			/missing token/i,
		);
	});
});
