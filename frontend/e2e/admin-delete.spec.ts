import { expect, test, type Page } from "@playwright/test";

/**
 * Admin delete confirmation in a real browser.
 *
 * The API is mocked at the network boundary, so the test needs no Nest server:
 * it proves the dialog gates on the exact handle and that the request carries
 * the `?confirm=` the backend requires.
 */

const USER = {
	id: "user-2",
	username: "verify-signup-1205",
	email: null,
	name: null,
	role: "USER",
	disabled: false,
	gameCount: 3,
	createdAt: "2026-12-01T10:00:00.000Z",
};

const ADMIN = {
	id: "admin-1",
	username: "admin",
	email: null,
	name: null,
	role: "ADMIN",
	disabled: false,
	gameCount: 0,
	createdAt: "2026-11-01T10:00:00.000Z",
};

async function signIn(page: Page) {
	await page.addInitScript(() => {
		window.localStorage.setItem(
			"gml-auth",
			JSON.stringify({
				user: { id: "admin-1", username: "admin", role: "ADMIN" },
				token: "gml.admin-1.0.9999999999.sig",
				expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
			}),
		);
	});
}

test("deletes only after the exact handle is typed, then sends confirm", async ({
	page,
}) => {
	await signIn(page);
	let deletedUrl: string | null = null;

	await page.route("**/api/admin/stats", (route) =>
		route.fulfill({
			json: {
				total: 2,
				active: 2,
				disabled: 0,
				archived: 0,
				admins: 1,
				signupsLast7Days: 2,
				signupsLast30Days: 2,
			},
		}),
	);

	await page.route(/\/api\/admin\/users(\?|\/|$)/, async (route) => {
		if (route.request().method() === "DELETE") {
			deletedUrl = route.request().url();
			await route.fulfill({ json: { deleted: true } });
			return;
		}
		await route.fulfill({ json: { data: [ADMIN, USER], nextCursor: null } });
	});

	await page.route("**/api/invites*", (route) =>
		route.fulfill({ json: { data: [] } }),
	);

	await page.goto("/admin");

	const row = page.getByTestId("admin-user-user-2");
	await expect(row).toBeVisible();
	await row.getByRole("button", { name: "Delete" }).click();

	const dialog = page.getByRole("dialog", { name: "Delete verify-signup-1205?" });
	await expect(dialog).toBeVisible();
	const confirm = dialog.getByRole("button", { name: "Delete" });
	const handle = dialog.getByRole("textbox");

	await expect(confirm).toBeDisabled();

	await handle.fill("wrong-name");
	await expect(confirm).toBeDisabled();

	await handle.fill("verify-signup-1205");
	await expect(confirm).toBeEnabled();

	await confirm.click();
	await expect(row).toHaveCount(0);
	expect(deletedUrl).toContain("/api/admin/users/user-2");
	expect(deletedUrl).toContain("confirm=verify-signup-1205");
});
