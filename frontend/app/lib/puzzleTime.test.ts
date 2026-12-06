import { describe, expect, it } from "vitest";
import { durationLabel, formatDuration } from "./puzzleTime";

describe("puzzle time", () => {
	it("formats milliseconds as minutes and seconds", () => {
		expect(formatDuration(0)).toBe("0:00");
		expect(formatDuration(7_400)).toBe("0:07");
		expect(formatDuration(65_000)).toBe("1:05");
		expect(formatDuration(3_600_000)).toBe("1:00:00");
		expect(formatDuration(-5)).toBe("0:00");
	});

	it("describes the duration for screen readers", () => {
		expect(durationLabel(1_000)).toBe("1 second");
		expect(durationLabel(7_000)).toBe("7 seconds");
		expect(durationLabel(60_000)).toBe("1 minute");
		expect(durationLabel(65_000)).toBe("1 minute 5 seconds");
	});
});
