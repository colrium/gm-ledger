import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RouteProgress } from "./RouteProgress";

const pathname = { current: "/library" };

vi.mock("next/navigation", () => ({
	usePathname: () => pathname.current,
}));

function bar(container: HTMLElement): HTMLElement {
	const element = container.querySelector(
		"[data-testid=route-progress-bar]",
	);
	if (!element) throw new Error("route progress bar is not rendered");
	return element as HTMLElement;
}

function renderBar() {
	return render(
		<>
			<RouteProgress />
			<a href="/progress">Progress</a>
		</>,
	);
}

describe("RouteProgress", () => {
	beforeEach(() => {
		pathname.current = "/library";
	});

	it("fills while an internal link navigates and clears on arrival", async () => {
		const user = userEvent.setup();
		const { container, rerender } = renderBar();

		expect(bar(container).style.width).toBe("0%");

		await user.click(screen.getByRole("link", { name: "Progress" }));
		expect(bar(container).style.width).toBe("15%");

		pathname.current = "/progress";
		rerender(
			<>
				<RouteProgress />
				<a href="/progress">Progress</a>
			</>,
		);

		await waitFor(() => expect(bar(container).style.width).toBe("100%"));
		await waitFor(() => expect(bar(container).style.width).toBe("0%"));
	});
});
