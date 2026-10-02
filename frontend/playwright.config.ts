import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PORT ?? 3100);
const baseURL = `http://127.0.0.1:${PORT}`;

/**
 * Smoke tests run against a production build (`next build` + `next start`) so we
 * exercise the real bundle, not the dev server.
 *
 * Uses the locally installed Google Chrome (`channel: "chrome"`) so CI and
 * developer machines do not need a separate `playwright install` download.
 */
export default defineConfig({
	testDir: "./e2e",
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 1 : 0,
	reporter: process.env.CI ? "line" : "list",
	timeout: 30_000,
	use: {
		baseURL,
		trace: "on-first-retry",
		channel: "chrome",
	},
	projects: [
		{ name: "desktop", use: { ...devices["Desktop Chrome"] } },
		{
			// The board and panels must stack rather than overflow on phones.
			name: "mobile",
			use: { ...devices["Pixel 7"] },
		},
	],
	webServer: {
		command: `npx next start -p ${PORT}`,
		url: baseURL,
		reuseExistingServer: !process.env.CI,
		timeout: 120_000,
	},
});
