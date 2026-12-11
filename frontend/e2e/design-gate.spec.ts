import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { signInAs } from "./session";

/**
 * Design gate checks (frontend M65): axe scans on representative signed-in
 * routes, plus keyboard behaviour that screenshots cannot prove (command
 * palette navigation and analyze arrow stepping).
 */

const scannable = [
	{ path: "/", name: "dashboard" },
	{ path: "/analyze", name: "analyze" },
	{ path: "/library", name: "library" },
	{ path: "/progress", name: "progress" },
	{ path: "/settings", name: "settings" },
];

for (const route of scannable) {
	test(`axe scan ${route.name}`, async ({ page }) => {
		await signInAs(page);
		await page.route("**/api/health", async (handled) => {
			await handled.fulfill({ json: { status: "ok" } });
		});
		await page.goto(route.path);
		await page.waitForLoadState("load");
		const results = await new AxeBuilder({ page }).analyze();
		const blocking = results.violations.filter((violation) =>
			["critical", "serious"].includes(violation.impact ?? ""),
		);
		expect(blocking).toEqual([]);
	});
}

test("command palette opens with Ctrl K and navigates by keyboard", async ({ page }) => {
	await signInAs(page);
	await page.route("**/api/health", async (handled) => {
		await handled.fulfill({ json: { status: "ok" } });
	});
	await page.goto("/");
	// Hydration is what registers the palette shortcut, so give the shell a
	// moment before pressing the keys (the desktop project passed by luck).
	await page.waitForTimeout(2000);
	await page.keyboard.press("Control+K");
	const search = page.getByLabel("Search pages");
	await expect(search).toBeVisible();
	await search.fill("lib");
	await page.keyboard.press("Enter");
	await page.waitForURL("**/library");
});

test("analyze arrow keys step through the sample game", async ({ page }) => {
	await signInAs(page);
	await page.route("**/api/health", async (handled) => {
		await handled.fulfill({ json: { status: "ok" } });
	});
	await page.goto("/analyze");
	await page.waitForLoadState("load");
	await page.waitForTimeout(1500);
	// The eval rail label is the observable position readout: stepping a ply
	// changes the evaluation it announces.
	const evalRail = page.locator("[aria-label^='Evaluation']").first();
	const before = await evalRail.getAttribute("aria-label");
	expect(before).toBeTruthy();
	await page.keyboard.press("ArrowRight");
	await expect(evalRail).not.toHaveAttribute("aria-label", before ?? "");
	await page.keyboard.press("ArrowLeft");
	await expect(evalRail).toHaveAttribute("aria-label", before ?? "");
});
