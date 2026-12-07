import type { Page } from "@playwright/test";

/**
 * Seed the stored session before the app boots. The `(app)` layout sends a
 * visitor without one to `/login`, so routed tests that need a board or the
 * analysis workspace must start signed in. The backend is mocked in these
 * specs, so the token only has to parse as a live session.
 */
export async function signInAs(
	page: Page,
	role: "USER" | "ADMIN" = "USER",
): Promise<void> {
	await page.addInitScript((sessionRole) => {
		window.localStorage.setItem(
			"gml-auth",
			JSON.stringify({
				user: {
					id: sessionRole === "ADMIN" ? "admin-1" : "e2e-user",
					username: sessionRole === "ADMIN" ? "admin" : "e2e-user",
					role: sessionRole,
				},
				token: `gml.${sessionRole.toLowerCase()}-1.0.9999999999.sig`,
				expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
			}),
		);
	}, role);
}
