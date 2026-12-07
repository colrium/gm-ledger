import { expect, test, type Page } from "@playwright/test";
import { Chess } from "chess.js";
import { signInAs } from "./session";

/**
 * End-to-end smoke: every route renders, and the play flow supports real
 * click-to-move, promotion, and game-over detection.
 *
 * Move lines are replayed with chess.js in the test to resolve each move's
 * from/to squares; the UI is then driven purely by clicking squares.
 */

const ROUTES = ["/", "/play", "/analyze", "/library", "/progress", "/settings"];

/** 11 plies: White's e-pawn captures on d8 and must choose a promotion piece. */
const PROMOTION_LINE = [
	"f4", "a5", "f5", "b6", "f6", "Na6", "fxe7", "b5", "g4", "f5", "exd8",
];

/** Fool's mate: 4 plies, ends the game with checkmate. */
const FOOLS_MATE = ["f3", "e5", "g4", "Qh4#"];

/**
 * Click through a SAN line on the board.
 *
 * A promoting move still gets both clicks: that is what queues the promotion
 * and opens the dialog: but we stop there so the caller can choose a piece.
 */
async function playLine(page: Page, sans: string[]) {
	const chess = new Chess();
	const board = page.locator(".chessboard");
	for (const san of sans) {
		const move = chess.move(san);
		if (!move) throw new Error(`illegal move in test line: ${san}`);
		await board.locator(`[data-square="${move.from}"]`).click();
		await board.locator(`[data-square="${move.to}"]`).click();
		if (move.promotion) return;
	}
}

for (const path of ROUTES) {
	test(`route ${path} renders without console errors`, async ({ page }) => {
		const errors: string[] = [];
		page.on("console", (msg) => {
			if (msg.type() === "error") errors.push(msg.text());
		});
		page.on("pageerror", (err) => errors.push(err.message));

		await page.goto(path);
		await expect(page.locator("main")).toBeVisible();
		await expect(page.getByRole("banner")).toBeVisible();

		// Backend calls fail in CI (no Nest server); ignore network noise.
		const fatal = errors.filter((e) => !/fetch|Failed to load resource/i.test(e));
		expect(fatal, `console errors on ${path}`).toEqual([]);
	});
}

test.describe("play flow", () => {
	test("board supports click-to-move", async ({ page }) => {
		await signInAs(page);
		await page.goto("/play");

		await expect(page.locator(".chessboard")).toBeVisible();
		await expect(page.locator(".chessboard-square")).toHaveCount(64);
		await expect(page.locator(".chessboard .chess-piece")).toHaveCount(32);

		await page.getByRole("button", { name: "White pawn on e2" }).click();
		await page.getByRole("button", { name: "e4", exact: true }).click();
		await expect(
			page.getByRole("button", { name: "White pawn on e4" }),
		).toBeVisible();
	});

	test("promotion dialog appears and applies the chosen piece", async ({ page }) => {
		await signInAs(page);
		await page.goto("/play");
		await playLine(page, PROMOTION_LINE);

		const dialog = page.getByRole("dialog", { name: /choose promotion piece/i });
		await expect(dialog).toBeVisible();

		// The pawn has not moved yet: the move is queued, not applied.
		await expect(
			page.getByRole("button", { name: /white pawn on e7/i }),
		).toBeVisible();

		// Choose a rook and confirm the pawn is replaced on the 8th rank.
		await page.getByRole("button", { name: "Promote to r" }).click();
		await expect(dialog).toBeHidden();
		await expect(
			page.getByRole("button", { name: "White rook on d8" }),
		).toBeVisible();
	});

	test("detects game over on checkmate", async ({ page }) => {
		await signInAs(page);
		await page.goto("/play");
		await playLine(page, FOOLS_MATE);

		await expect(page.getByText(/Checkmate: Black wins/i)).toBeVisible();
	});
});

test("board never overflows the viewport horizontally", async ({ page }) => {
	await signInAs(page);
	await page.goto("/play");
	const box = await page.locator(".chessboard").boundingBox();
	expect(box).not.toBeNull();
	expect(box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
});
