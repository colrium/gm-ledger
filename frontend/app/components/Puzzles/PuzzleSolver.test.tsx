import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Chess } from "chess.js";
import { PuzzleSolver } from "./PuzzleSolver";

const mocks = vi.hoisted(() => ({
	next: vi.fn(),
	attempt: vi.fn(),
	stats: vi.fn(),
}));

vi.mock("@/app/lib/puzzlesApi", () => {
	class PuzzleApiError extends Error {
		readonly status?: number;
		constructor(message: string, status?: number) {
			super(message);
			this.name = "PuzzleApiError";
			this.status = status;
		}
	}
	return {
		PuzzleApiError,
		puzzlesApi: {
			next: mocks.next,
			attempt: mocks.attempt,
			stats: mocks.stats,
		},
	};
});

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const fenAfterE5 = (() => {
	const chess = new Chess();
	chess.move("e4");
	chess.move("e5");
	return chess.fen();
})();

const PUZZLE = {
	id: "p1",
	fen: START,
	playerColor: "w" as const,
	rating: 1200,
	themes: ["fork", "mateIn1"],
	gameUrl: null,
	openingTags: [],
	moveCount: 1,
};

const STATS = {
	rating: 1216,
	solved: 3,
	attempts: 4,
	accuracy: 0.75,
	streak: 2,
	bestStreak: 2,
	themes: [],
};

async function clickSquare(user: ReturnType<typeof userEvent.setup>, square: string) {
	const el = document.querySelector(`[data-square="${square}"]`);
	if (!el) throw new Error(`square ${square} is not on the board`);
	await user.click(el as HTMLElement);
}

async function play(user: ReturnType<typeof userEvent.setup>, from: string, to: string) {
	await clickSquare(user, from);
	await clickSquare(user, to);
}

describe("PuzzleSolver", () => {
	beforeEach(() => {
		mocks.next.mockReset();
		mocks.attempt.mockReset();
		mocks.stats.mockReset();
		mocks.next.mockResolvedValue(PUZZLE);
		mocks.stats.mockResolvedValue(STATS);
	});

	it("refuses a wrong move without advancing the board", async () => {
		const user = userEvent.setup();
		mocks.attempt.mockResolvedValue({
			correct: false,
			reply: null,
			solved: false,
			retries: 1,
		});

		render(<PuzzleSolver />);
		await waitFor(() =>
			expect(document.querySelector('[data-square="e2"]')).toBeInTheDocument(),
		);

		await play(user, "a2", "a3");

		await waitFor(() =>
			expect(mocks.attempt).toHaveBeenCalledWith("p1", {
				fen: START,
				move: "a2a3",
				durationMs: expect.any(Number) as number,
			}),
		);
		expect(
			await screen.findByText("Not the move — try again."),
		).toBeInTheDocument();
		// The pawn is still on a2: the position never advanced.
		expect(
			document.querySelector('[data-square="a2"]')?.getAttribute("aria-label"),
		).toBe("White pawn on a2");
	});

	it("applies the server's reply after a correct move", async () => {
		const user = userEvent.setup();
		mocks.attempt.mockResolvedValue({
			correct: true,
			reply: { uci: "e7e5", san: "e5", fen: fenAfterE5 },
			solved: false,
			retries: 0,
		});

		render(<PuzzleSolver />);
		await waitFor(() =>
			expect(document.querySelector('[data-square="e2"]')).toBeInTheDocument(),
		);

		await play(user, "e2", "e4");

		expect(await screen.findByText("Correct — keep going.")).toBeInTheDocument();
		expect(
			document.querySelector('[data-square="e5"]')?.getAttribute("aria-label"),
		).toBe("Black pawn on e5");
	});

	it("shows the solution and advances to the next puzzle when solved", async () => {
		const user = userEvent.setup();
		mocks.attempt.mockResolvedValue({
			correct: true,
			reply: null,
			solved: true,
			retries: 2,
			solution: [
				{ san: "e4", uci: "e2e4" },
				{ san: "e5", uci: "e7e5" },
			],
		});

		render(<PuzzleSolver />);
		await waitFor(() =>
			expect(document.querySelector('[data-square="e2"]')).toBeInTheDocument(),
		);

		await play(user, "e2", "e4");

		expect(await screen.findByText("Solved.")).toBeInTheDocument();
		expect(screen.getByText(/after 2 retries/)).toBeInTheDocument();
		expect(screen.getByText("e4")).toBeInTheDocument();

		await user.click(screen.getAllByRole("button", { name: "Next puzzle" })[0]!);
		await waitFor(() => expect(mocks.next).toHaveBeenCalledTimes(2));
	});

	it("explains an empty puzzle set instead of showing a board", async () => {
		const { PuzzleApiError } = await import("@/app/lib/puzzlesApi");
		mocks.next.mockRejectedValue(
			new PuzzleApiError("No puzzles available — run `npm run puzzles:import`"),
		);

		render(<PuzzleSolver />);

		expect(
			await screen.findByText(/No puzzles available/),
		).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
	});
});
