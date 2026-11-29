import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LoginModal } from "./LoginModal";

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

describe("LoginModal", () => {
	beforeEach(() => {
		window.localStorage.clear();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		window.localStorage.clear();
	});

	it("signs in with the typed username and password", async () => {
		const user = userEvent.setup();
		const fetchMock = mockFetch(SESSION);
		const onSession = vi.fn();

		render(
			<LoginModal open onClose={() => {}} onSession={onSession} />,
		);

		await user.type(screen.getByLabelText("Username"), "club-player");
		await user.type(screen.getByLabelText("Password"), "hunter2-hunter2");
		await user.click(screen.getByRole("button", { name: "Sign in" }));

		await waitFor(() => expect(onSession).toHaveBeenCalledWith(SESSION));
		const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(url).toContain("/api/auth/login");
		expect(JSON.parse(String(init.body))).toEqual({
			username: "club-player",
			password: "hunter2-hunter2",
		});
	});

	it("creates an account from the Create account tab", async () => {
		const user = userEvent.setup();
		const fetchMock = mockFetch(SESSION);

		render(
			<LoginModal open onClose={() => {}} onSession={() => {}} />,
		);

		await user.click(screen.getByRole("button", { name: "New account" }));
		await user.type(screen.getByLabelText("Username"), "new-player");
		await user.type(screen.getByLabelText("Password"), "long-enough-pass");
		await user.click(screen.getByRole("button", { name: "Create account" }));

		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
		const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(url).toContain("/api/auth/register");
		expect(JSON.parse(String(init.body))).toEqual({
			username: "new-player",
			password: "long-enough-pass",
		});
	});

	it("shows the backend's error instead of signing in", async () => {
		const user = userEvent.setup();
		mockFetch({ message: "Wrong username or password." }, false, 401);
		const onSession = vi.fn();

		render(
			<LoginModal open onClose={() => {}} onSession={onSession} />,
		);

		await user.type(screen.getByLabelText("Username"), "club-player");
		await user.type(screen.getByLabelText("Password"), "nope");
		await user.click(screen.getByRole("button", { name: "Sign in" }));

		expect(
			await screen.findByText("Wrong username or password."),
		).toBeInTheDocument();
		expect(onSession).not.toHaveBeenCalled();
	});
});
