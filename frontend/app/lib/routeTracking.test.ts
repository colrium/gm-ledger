import { beforeEach, describe, expect, it } from "vitest";
import {
	libraryEntryCount,
	recordPathname,
	resetRouteTracking,
} from "./routeTracking";

describe("library route entries", () => {
	beforeEach(() => {
		resetRouteTracking();
	});

	it("does not count a direct load of the library", () => {
		recordPathname("/library");
		expect(libraryEntryCount()).toBe(0);
	});

	it("counts an arrival from another route once", () => {
		recordPathname("/settings");
		recordPathname("/library");
		recordPathname("/library");
		expect(libraryEntryCount()).toBe(1);
	});

	it("counts each later return, but not a trip away and back to the same path", () => {
		recordPathname("/");
		recordPathname("/library");
		recordPathname("/analyze");
		recordPathname("/library");
		expect(libraryEntryCount()).toBe(2);
	});
});
