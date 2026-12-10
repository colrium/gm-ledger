import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ActivityHeatmap } from "./ActivityHeatmap";

const days = (counts: number[]) =>
	counts.map((total, index) => ({
		date: `2026-12-${String(index + 1).padStart(2, "0")}`,
		total,
	}));

describe("ActivityHeatmap", () => {
	it("names every day and its count for screen readers", () => {
		render(<ActivityHeatmap days={days([0, 2, 5])} label="Training activity" />);
		expect(screen.getByText("2026-12-02")).toBeInTheDocument();
		expect(screen.getByText("2 actions")).toBeInTheDocument();
		expect(screen.getByText("5 actions")).toBeInTheDocument();
	});

	it("prints the window length", () => {
		render(<ActivityHeatmap days={days([1, 1])} />);
		expect(screen.getByText(/last 2 days/)).toBeInTheDocument();
	});
});
