import { describe, expect, it } from "vitest";
import { arrowPath } from "./BestMoveArrow";

describe("arrowPath", () => {
	it("draws ordinary moves as a straight, trimmed line", () => {
		const d = arrowPath("e2", "e4", "w");
		expect(d).toMatch(/^M 4\.5 6\.5 L 4\.5 /);
		expect(d).not.toContain("Q");
	});

	it("draws a knight move as a rounded right angle on the long leg first", () => {
		// g1 -> f3 is one file left and two ranks up, so the turn is at (g1.x, f3.y).
		const d = arrowPath("g1", "f3", "w");
		expect(d).toContain("Q 6.5 5.5");
		expect(d.split("L")).toHaveLength(3);
	});

	it("keeps the right angle after flipping the board", () => {
		// Flipped, g1 -> f3 runs one file right and two ranks down; the corner
		// stays on the same board square, expressed in flipped coordinates.
		const d = arrowPath("g1", "f3", "b");
		expect(d).toContain("Q 1.5 2.5");
	});
});
