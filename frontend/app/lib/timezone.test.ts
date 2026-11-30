import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	FALLBACK_TIMEZONE,
	browserTimezone,
	resetTimezoneSync,
	syncTimezone,
	syncTimezoneOnce,
	timezoneMatches,
} from "./timezone";

describe("browserTimezone", () => {
	it("returns the resolved IANA zone", () => {
		const spy = vi
			.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
			.mockReturnValue({ timeZone: "Africa/Nairobi" } as never);
		expect(browserTimezone()).toBe("Africa/Nairobi");
		spy.mockRestore();
	});

	it("falls back to UTC when the browser reports nothing", () => {
		const spy = vi
			.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
			.mockReturnValue({ timeZone: "" } as never);
		expect(browserTimezone()).toBe(FALLBACK_TIMEZONE);
		spy.mockRestore();
	});
});

describe("timezoneMatches", () => {
	it("is true only for a stored zone that equals the local one", () => {
		expect(timezoneMatches("Europe/Berlin", "Europe/Berlin")).toBe(true);
		expect(timezoneMatches("UTC", "Europe/Berlin")).toBe(false);
		expect(timezoneMatches(null, "Europe/Berlin")).toBe(false);
	});
});

describe("syncTimezone", () => {
	const fetchMock = vi.fn();

	beforeEach(() => {
		vi.stubGlobal("fetch", fetchMock);
		fetchMock.mockReset();
		resetTimezoneSync();
		vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
			timeZone: "Europe/Berlin",
		} as never);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it("sends one PATCH and returns the zone the server stored", async () => {
		fetchMock.mockResolvedValue({
			ok: true,
			json: async () => ({ timezone: "Europe/Berlin" }),
		});

		await expect(syncTimezone("Europe/Berlin")).resolves.toBe("Europe/Berlin");
		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(url).toContain("/api/auth/timezone");
		expect(init.method).toBe("PATCH");
		expect(JSON.parse(String(init.body))).toEqual({ timezone: "Europe/Berlin" });
	});

	it("sends once per signed-in session, not on every render", async () => {
		fetchMock.mockResolvedValue({
			ok: true,
			json: async () => ({ timezone: "Europe/Berlin" }),
		});

		await expect(syncTimezoneOnce("user_1", null)).resolves.toBe("Europe/Berlin");
		await expect(syncTimezoneOnce("user_1", null)).resolves.toBeNull();
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it("sends again for a different user", async () => {
		fetchMock.mockResolvedValue({
			ok: true,
			json: async () => ({ timezone: "Europe/Berlin" }),
		});

		await syncTimezoneOnce("user_1", null);
		await syncTimezoneOnce("user_2", null);
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it("skips the request when the server already has this zone", async () => {
		await expect(
			syncTimezoneOnce("user_1", "Europe/Berlin"),
		).resolves.toBe("Europe/Berlin");
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("throws the server's message when the zone is refused", async () => {
		fetchMock.mockResolvedValue({
			ok: false,
			status: 400,
			json: async () => ({ message: "timezone must be an IANA name" }),
		});

		await expect(syncTimezone("Not/AZone")).rejects.toThrow(/IANA name/);
	});
});
