import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GameEvalSparkline } from "./GameEvalSparkline";

describe("GameEvalSparkline", () => {
	it("draws the series with an accessible summary", () => {
		render(
			<GameEvalSparkline
				series={[0.2, 0.5, -1.4]}
				classifications={["BEST", "GOOD", "MISTAKE"]}
			/>,
		);

		expect(
			screen.getByRole("img", {
				name: /Evaluation graph over 3 moves, ending at -1.4 pawns for white/,
			}),
		).toBeInTheDocument();
		expect(document.querySelector("path")).not.toBeNull();
	});

	it("marks blunders in the label", () => {
		render(
			<GameEvalSparkline
				series={[0.2, -3.1]}
				classifications={["BEST", "BLUNDER"]}
			/>,
		);

		expect(
			screen.getByRole("img", { name: /with blunders marked/ }),
		).toBeInTheDocument();
	});

	it("renders no invented curve without a series", () => {
		render(<GameEvalSparkline series={null} />);

		expect(screen.getByText("Not available")).toBeInTheDocument();
		expect(document.querySelector("path")).toBeNull();
	});

	it("clamps extreme evaluations into the plot", () => {
		render(<GameEvalSparkline series={[0, 42, -42]} />);

		const path = document.querySelector("path")!;
		expect(path.getAttribute("d")).toContain("6");
		expect(
			screen.getByRole("img", { name: /ending at -42.0 pawns/ }),
		).toBeInTheDocument();
	});

	it("draws a single-point game as a dot-ready path", () => {
		render(<GameEvalSparkline series={[0.7]} />);

		expect(
			screen.getByRole("img", { name: /over 1 moves/ }),
		).toBeInTheDocument();
	});
});
