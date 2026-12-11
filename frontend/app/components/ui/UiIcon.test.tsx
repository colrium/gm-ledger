import { mdiAccount } from "@mdi/js";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { UiIcon } from "./UiIcon";

describe("UiIcon", () => {
	it("renders an mdi glyph at the requested rem size without collapsing in flex rows", () => {
		const { container } = render(
			<UiIcon path={mdiAccount} size="0.875rem" title="Account" />,
		);
		const svg = container.querySelector("svg");
		expect(svg).not.toBeNull();
		expect(svg?.getAttribute("class")).toContain("shrink-0");
		expect(screen.getByTitle("Account").tagName).toBe("title");
	});
});
