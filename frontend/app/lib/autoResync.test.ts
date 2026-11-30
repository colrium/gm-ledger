import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	AUTO_RESYNC_EVENT,
	AUTO_RESYNC_STORAGE_KEY,
	autoResyncEnabled,
	setAutoResyncPreference,
} from "./autoResync";

describe("auto-resync preference", () => {
	beforeEach(() => {
		window.localStorage.clear();
	});

	it("is off by default and stays off for an unknown value", () => {
		expect(autoResyncEnabled()).toBe(false);
		window.localStorage.setItem(AUTO_RESYNC_STORAGE_KEY, "sometimes");
		expect(autoResyncEnabled()).toBe(false);
	});

	it("persists an explicit choice", () => {
		setAutoResyncPreference(true);
		expect(autoResyncEnabled()).toBe(true);
		expect(window.localStorage.getItem(AUTO_RESYNC_STORAGE_KEY)).toBe("on");

		setAutoResyncPreference(false);
		expect(autoResyncEnabled()).toBe(false);
		expect(window.localStorage.getItem(AUTO_RESYNC_STORAGE_KEY)).toBe("off");
	});

	it("notifies readers in this tab", () => {
		const listener = vi.fn();
		window.addEventListener(AUTO_RESYNC_EVENT, listener);
		setAutoResyncPreference(true);
		window.removeEventListener(AUTO_RESYNC_EVENT, listener);
		expect(listener).toHaveBeenCalledTimes(1);
	});
});
