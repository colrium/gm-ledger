import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Sparkline } from "./Sparkline";

describe("Sparkline", () => {
	it("names the first and last reading", () => {
		render(<Sparkline values={[1200, 1230, 1260]} label="Rating trend" />);
		expect(
			screen.getByRole("img", { name: "Rating trend: 1200 to 1260" }),
		).toBeInTheDocument();
	});

	it("says there is no data instead of drawing an empty line", () => {
		render(<Sparkline values={[]} label="Rating trend" />);
		expect(screen.getByText("Rating trend: no data")).toBeInTheDocument();
	});
});
