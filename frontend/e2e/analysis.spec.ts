import { expect, test, type Page } from "@playwright/test";
import { Chess } from "chess.js";
import { signInAs } from "./session";

/**
 * Stored-analysis end-to-end test: seed → run → reload → hydrated graph.
 *
 * The backend contract is mocked at the network boundary so the test needs no
 * Nest server or Stockfish binary, but everything above the wire is the real
 * app: the library hand-off URL, `GET /api/games/:id`, the 202 run contract,
 * `GET /api/analysis/:gameId`, and the eval hydration that draws the graph.
 */

const GAME_ID = "seed-game";
const LINE = ["e4", "e5", "Nf3", "Nc6"];
const PGN = "[Event \"e2e\"]\n[White \"seed\"]\n[Black \"seed\"]\n[Result \"*\"]\n\n1. e4 e5 2. Nf3 Nc6 *";

/** FENs after 0..4 plies, from chess.js: the same positions the app replays. */
function fensAfterPlies(): string[] {
	const chess = new Chess();
	const fens = [chess.fen()];
	for (const san of LINE) {
		chess.move(san);
		fens.push(chess.fen());
	}
	return fens;
}

const FENS = fensAfterPlies();

/**
 * 4 plies; 3...Nc6 drops 3.3 pawns from Black's side → one blunder dot.
 * Evals are white-centric, so Black's loss *raises* the number.
 */
const ROWS = [
	{ ply: 0, san: "e4", bestMove: "e2e4", playedUci: "e2e4", pv: "e2e4 e7e5 g1f3", before: 0.2, after: 0.3 },
	{ ply: 1, san: "e5", bestMove: "e7e5", playedUci: "e7e5", before: 0.3, after: 0.25 },
	{ ply: 2, san: "Nf3", bestMove: "g1f3", playedUci: "g1f3", pv: "g1f3 b8c6", before: 0.25, after: 0.3 },
	{ ply: 3, san: "Nc6", bestMove: "b8c6", playedUci: "b8c6", before: 0.3, after: 3.6 },
].map((row) => ({
	...row,
	fenBefore: FENS[row.ply],
	evalBefore: row.before,
	evalAfter: row.after,
	centipawnLoss:
		row.ply % 2 === 0
			? Math.max(0, Math.round((row.before - row.after) * 100))
			: Math.max(0, Math.round((row.after - row.before) * 100)),
	classification: "BLUNDER" as const,
}));

function completedAnalysis() {
	return {
		id: "analysis-1",
		gameId: GAME_ID,
		status: "COMPLETED",
		depth: 16,
		engineVersion: "Stockfish 17.1",
		accuracyWhite: 92.4,
		accuracyBlack: 61.8,
		blunderCount: 1,
		mistakeCount: 0,
		inaccuracyCount: 0,
		completedAt: "2026-11-29T00:00:00.000Z",
		moves: ROWS,
	};
}

async function mockBackend(page: Page, state: { ran: boolean; runs: number }) {
	await page.route(`**/api/games/${GAME_ID}`, async (route) => {
		await route.fulfill({
			status: 200,
			contentType: "application/json",
			body: JSON.stringify({ id: GAME_ID, pgn: PGN }),
		});
	});

	// Seeded state: the game exists but has never been analysed.
	await page.route(new RegExp(`/api/analysis/${GAME_ID}$`), async (route) => {
		if (!state.ran) {
			await route.fulfill({ status: 404, body: "{}" });
			return;
		}
		await route.fulfill({
			status: 200,
			contentType: "application/json",
			body: JSON.stringify(completedAnalysis()),
		});
	});

	// 202 contract: the run is queued, the polling GET above resolves it.
	await page.route(
		new RegExp(`/api/analysis/${GAME_ID}/run\\?`),
		async (route) => {
			state.runs += 1;
			state.ran = true;
			await route.fulfill({
				status: 202,
				contentType: "application/json",
				body: JSON.stringify({ id: "analysis-1", gameId: GAME_ID, status: "PENDING", depth: 16 }),
			});
		},
	);
}

test("a stored analysis hydrates on reload without running the engine again", async ({
	page,
}) => {
	const state = { ran: false, runs: 0 };
	await mockBackend(page, state);
	await signInAs(page);

	await page.goto(`/analyze?gameId=${GAME_ID}`);

	// Seeded, unanalysed: the panel offers a run, and the graph has no markers.
	await expect(page.getByRole("button", { name: "Run analysis" })).toBeVisible();
	await expect(
		page.getByRole("button", { name: /jump to .*blunder/i }),
	).toHaveCount(0);

	await page.getByRole("button", { name: "Run analysis" }).click();

	// The 202 receipt is followed by the stored row; the review panel reads it.
	await expect(page.getByText("White accuracy")).toBeVisible();
	await expect(page.getByText("92.4%")).toBeVisible();
	await expect(page.getByText("61.8%")).toBeVisible();
	expect(state.runs).toBe(1);

	// Reload: the graph must come back from GET alone (no second POST).
	await page.reload();
	await expect(page.getByText("White accuracy")).toBeVisible();
	await expect(
		page.getByRole("button", { name: /jump to nc6, blunder/i }),
	).toHaveCount(1);
	expect(state.runs).toBe(1);
});
