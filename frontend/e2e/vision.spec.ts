import { expect, test } from "@playwright/test";
import { signInAs } from "./session";

/**
 * Vision lab v2 smoke (frontend M66). The vision API is mocked at the route
 * level: stats and the blindfold token come from fixtures, and the stored
 * result is captured so the test can assert the client posts the run it
 * played instead of inventing a level.
 */

const levelState = (drill: string, level: number) => ({
	drill,
	level,
	recommendedLevel: level,
	nextLevel: level < 5 ? level + 1 : null,
	passAccuracyPercent: 90,
	demoteAccuracyPercent: 60,
	runsNeeded: 3,
	minTotalAttempts: 30,
	rule: `Pass level ${level} with 90% over your last three runs.`,
});

const statsBody = {
	drills: ["COORDINATES", "KNIGHT_PATH", "SQUARE_COLOR", "DIAGONALS", "ATTACK_MAP", "BLINDFOLD"].map(
		(drill) => ({
			drill,
			bestScore: null,
			runs: 0,
			lastTen: [],
			accuracyTrend: [],
			levelState: levelState(drill, 1),
		}),
	),
};

test("coordinates drill saves through the vision API", async ({ page }) => {
	const posted: unknown[] = [];
	await signInAs(page);
	await page.route("**/api/vision/stats", async (route) => {
		await route.fulfill({ json: statsBody });
	});
	await page.route("**/api/vision/results", async (route) => {
		const body = route.request().postDataJSON();
		posted.push(body);
		await route.fulfill({
			json: {
				result: {
					id: "r1",
					userId: "e2e-user",
					drill: "COORDINATES",
					level: 1,
					mode: "TIMED",
					attempts: 1,
					correct: 1,
					score: 1,
					durationMs: 1000,
					details: null,
					createdAt: new Date().toISOString(),
					accuracy: 100,
				},
				levelState: levelState("COORDINATES", 2),
			},
		});
	});
	await page.route("**/api/health", async (route) => {
		await route.fulfill({ json: { status: "ok" } });
	});

	await page.goto("/vision");
	await page.getByRole("button", { name: /Start Coordinates/i }).click();
	const target = await page.getByText(/^Find [a-h][1-8]$/).innerText();
	const square = target.replace("Find ", "").trim();
	await page.getByRole("button", { name: new RegExp(`Square ${square}`) }).click();
	await page.getByRole("button", { name: "Finish run" }).click();
	await expect(page.getByText(/Saved\. Pass level 2/)).toBeVisible();
	expect(posted).toHaveLength(1);
	expect(posted[0]).toMatchObject({ drill: "COORDINATES", attempts: 1, correct: 1 });
});

test("blindfold round scores through the token endpoint", async ({ page }) => {
	await signInAs(page);
	await page.route("**/api/vision/stats", async (route) => {
		await route.fulfill({ json: statsBody });
	});
	await page.route("**/api/vision/blindfold/next*", async (route) => {
		await route.fulfill({
			json: {
				token: "tok",
				fen: "4k3/8/8/3q4/8/5N2/8/4K2R w - - 0 1",
				showMs: 100,
				source: "Your game: Test vs Rival",
				level: 1,
				pieceCount: 3,
			},
		});
	});
	await page.route("**/api/vision/blindfold/attempt", async (route) => {
		await route.fulfill({
			json: {
				result: {
					id: "r2",
					userId: "e2e-user",
					drill: "BLINDFOLD",
					level: 1,
					mode: "UNTIMED",
					attempts: 5,
					correct: 3,
					score: 3,
					durationMs: 4000,
					details: null,
					createdAt: new Date().toISOString(),
					accuracy: 60,
				},
				levelState: levelState("BLINDFOLD", 1),
				diff: {
					correct: [{ square: "d5", color: "b", type: "q" }],
					missing: [{ square: "f3", color: "w", type: "n" }],
					extra: [],
					total: 5,
				},
			},
		});
	});
	await page.route("**/api/health", async (route) => {
		await route.fulfill({ json: { status: "ok" } });
	});

	await page.goto("/vision");
	await page.getByRole("button", { name: /Start Blindfold/i }).click();
	await expect(page.getByText(/Rebuild the position/)).toBeVisible();
	await page.getByRole("button", { name: /Black q, 1 left/ }).click();
	await page.getByRole("button", { name: /Square d5/ }).click();
	await page.getByRole("button", { name: "Submit recall" }).click();
	await expect(page.getByText("Blindfold diff")).toBeVisible();
});
