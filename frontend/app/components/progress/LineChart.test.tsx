import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LineChart } from "./LineChart";

describe("LineChart", () => {
	it("draws a single real point instead of the empty state", () => {
		render(
			<LineChart series={[{ x: "2026-11-28T00:00:00.000Z", y: 94.3 }]} unit="%" precision={1} />,
		);

		expect(screen.queryByText(/Not enough data yet/)).toBeNull();
		expect(screen.getByRole("img").getAttribute("aria-label")).toContain("94.3%");
		expect(screen.getByText(/1 snapshot so far/)).toBeTruthy();
		// One date label, not the same date twice.
		expect(screen.getAllByText("Nov 28")).toHaveLength(1);
	});

	it("keeps the empty state when there is no point", () => {
		render(<LineChart series={[{ x: "2026-11-28T00:00:00.000Z", y: null }]} />);

		expect(screen.getByText(/Not enough data yet/)).toBeTruthy();
	});
});
