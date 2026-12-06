import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import {
	mdiAlertCircle,
	mdiCheckDecagram,
	mdiCloseCircle,
	mdiStarFourPoints,
} from "@mdi/js";
import {
	MoveBadge,
	VERDICT_ICONS,
	badgePosition,
	verdictSeverity,
} from "./MoveBadge";

describe("MoveBadge", () => {
	it("uses the right icon for each stored verdict", () => {
		expect(VERDICT_ICONS).toEqual({
			BLUNDER: mdiCloseCircle,
			MISTAKE: mdiAlertCircle,
			GREAT: mdiStarFourPoints,
			BRILLIANT: mdiCheckDecagram,
		});
	});

	it("names the verdict and the move it belongs to", () => {
		render(<MoveBadge square="h4" severity="BLUNDER" san="Qh4#" />);

		const badge = screen.getByRole("img", { name: "Blunder: Qh4#" });
		expect(badge).toHaveClass("move-badge");
		expect(badge.getAttribute("style")).toContain("var(--blunder)");
	});

	it("draws nothing for a move without one of the four verdicts", () => {
		const { container } = render(
			<MoveBadge square="e4" severity="BEST" san="e4" />,
		);
		expect(container).toBeEmptyDOMElement();
		expect(verdictSeverity("BOOK")).toBeNull();
		expect(verdictSeverity(null)).toBeNull();
		expect(verdictSeverity("GREAT")).toBe("GREAT");
	});

	it("positions the badge from the board's orientation", () => {
		// a1 is bottom-left as White and top-right as Black.
		expect(badgePosition("a1", "w")).toEqual({ left: "12.5%", top: "87.5%" });
		expect(badgePosition("a1", "b")).toEqual({ left: "100%", top: "0%" });
	});
});
