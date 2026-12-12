import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Chess } from "chess.js";
import { PuzzleApiError } from "@/app/lib/puzzlesApi";
import { PuzzleSolver } from "./PuzzleSolver";

const mocks = vi.hoisted(() => ({
	next: vi.fn(),
	attempt: vi.fn(),
	hint: vi.fn(),
	stats: vi.fn(),
	playSound: vi.fn(),
}));

vi.mock("@/app/lib/moveSound", () => ({
	playMoveSound: mocks.playSound,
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
			hint: mocks.hint,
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

const SESSION = {
	sessionId: "s1",
	status: "ACTIVE" as const,
	elapsedMs: 0,
	wrongMoves: 0,
	hintsUsed: 0,
};

const PUZZLE = {
	id: "p1",
	fen: START,
	playerColor: "w" as const,
	rating: 1200,
	themes: ["fork", "mateIn1"],
	gameUrl: null,
	openingTags: [],
	moveCount: 1,
	sessionId: "s1",
	session: SESSION,
};

function attemptResult(overrides: Record<string, unknown> = {}) {
	return {
		correct: false,
		reply: null,
		solved: false,
		retries: 1,
		session: { ...SESSION, wrongMoves: 1 },
		...overrides,
	};
}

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
		mocks.hint.mockReset();
		mocks.stats.mockReset();
		mocks.playSound.mockReset();
		mocks.next.mockResolvedValue(PUZZLE);
		mocks.stats.mockResolvedValue(STATS);
	});

	it("refuses a wrong move without advancing the board", async () => {
		const user = userEvent.setup();
		mocks.attempt.mockResolvedValue(attemptResult());

		render(<PuzzleSolver />);
		await waitFor(() =>
			expect(document.querySelector('[data-square="e2"]')).toBeInTheDocument(),
		);

		await play(user, "a2", "a3");

		await waitFor(() =>
			expect(mocks.attempt).toHaveBeenCalledWith("p1", {
				sessionId: "s1",
				fen: START,
				move: "a2a3",
			}),
		);
		expect(
			await screen.findByText("Not the move: try again."),
		).toBeInTheDocument();
		expect(mocks.playSound).toHaveBeenCalledWith("wrong_move");
		expect(mocks.playSound).toHaveBeenCalledWith("puzzle_start");
		// The pawn is still on a2: the position never advanced.
		expect(
			document.querySelector('[data-square="a2"]')?.getAttribute("aria-label"),
		).toBe("2 White pawn on a2");
	});

	it("applies the server's reply after a correct move", async () => {
		const user = userEvent.setup();
		mocks.attempt.mockResolvedValue(
			attemptResult({
				correct: true,
				reply: { uci: "e7e5", san: "e5", fen: fenAfterE5 },
				retries: 0,
				session: SESSION,
			}),
		);

		render(<PuzzleSolver />);
		await waitFor(() =>
			expect(document.querySelector('[data-square="e2"]')).toBeInTheDocument(),
		);

		await play(user, "e2", "e4");

		expect(await screen.findByText("Correct: keep going.")).toBeInTheDocument();
		expect(
			document.querySelector('[data-square="e5"]')?.getAttribute("aria-label"),
		).toBe("Black pawn on e5");
		expect(mocks.playSound).toHaveBeenCalledWith("move");
	});

	it("shows the solution and advances to the next puzzle when solved", async () => {
		const user = userEvent.setup();
		mocks.attempt.mockResolvedValue(
			attemptResult({
				correct: true,
				reply: null,
				solved: true,
				retries: 2,
				durationMs: 12_000,
				session: {
					...SESSION,
					status: "SOLVED",
					elapsedMs: 12_000,
					hintsUsed: 1,
				},
				solution: [
					{ san: "e4", uci: "e2e4" },
					{ san: "e5", uci: "e7e5" },
				],
			}),
		);

		render(<PuzzleSolver />);
		await waitFor(() =>
			expect(document.querySelector('[data-square="e2"]')).toBeInTheDocument(),
		);

		await play(user, "e2", "e4");

		expect(await screen.findByText("Solved.")).toBeInTheDocument();
		expect(mocks.playSound).toHaveBeenCalledWith("puzzle_solved");
		expect(screen.getByText(/after 2 retries/)).toBeInTheDocument();
		expect(
			screen.getByText(/Solved in 0:12 after 2 retries, 1 hint used/),
		).toBeInTheDocument();
		expect(screen.getByText("e4")).toBeInTheDocument();

		await user.click(screen.getAllByRole("button", { name: "Next puzzle" })[0]!);
		await waitFor(() => expect(mocks.next).toHaveBeenCalledTimes(2));
	});

	it("plays the puzzle timeout sound when a solve session expires", async () => {
		const user = userEvent.setup();
		mocks.attempt.mockRejectedValue(
			new PuzzleApiError("This solve session expired; load a new puzzle", 410),
		);

		render(<PuzzleSolver />);
		await waitFor(() =>
			expect(document.querySelector('[data-square="e2"]')).toBeInTheDocument(),
		);
		await play(user, "e2", "e4");

		await waitFor(() =>
			expect(mocks.playSound).toHaveBeenCalledWith("puzzle_timedout"),
		);
	});

	it("requests one hint per click and highlights the returned square", async () => {
		const user = userEvent.setup();
		mocks.hint
			.mockResolvedValueOnce({
				level: 1,
				text: "The tactical idea is a fork.",
				square: null,
				session: { ...SESSION, hintsUsed: 1 },
			})
			.mockResolvedValueOnce({
				level: 2,
				text: "The piece to move is on e2.",
				square: "e2",
				session: { ...SESSION, hintsUsed: 2 },
			});

		render(<PuzzleSolver />);
		await waitFor(() =>
			expect(document.querySelector('[data-square="e2"]')).toBeInTheDocument(),
		);

		await user.click(screen.getByRole("button", { name: /^Hint/ }));
		expect(
			await screen.findByText("The tactical idea is a fork."),
		).toBeInTheDocument();
		expect(mocks.hint).toHaveBeenCalledTimes(1);
		expect(mocks.hint).toHaveBeenCalledWith("p1", "s1");

		await user.click(screen.getByRole("button", { name: /^Hint/ }));
		expect(
			await screen.findByText("The piece to move is on e2."),
		).toBeInTheDocument();
		expect(mocks.hint).toHaveBeenCalledTimes(2);
		expect(
			document
				.querySelector('[data-square="e2"]')
				?.className.includes("square-hint"),
		).toBe(true);
		expect(
			screen.getByRole("button", { name: /^Hint/ }),
		).toHaveTextContent("1 left");
	});

	it("disables the hint action once all levels are used", async () => {
		mocks.next.mockResolvedValue({
			...PUZZLE,
			session: { ...SESSION, hintsUsed: 3 },
		});

		render(<PuzzleSolver />);
		await waitFor(() =>
			expect(document.querySelector('[data-square="e2"]')).toBeInTheDocument(),
		);

		expect(screen.getByRole("button", { name: /^Hint/ })).toBeDisabled();
		expect(mocks.hint).not.toHaveBeenCalled();
	});

	it("shows the server's live metrics and resets the timer on Next", async () => {
		const user = userEvent.setup();
		mocks.next
			.mockResolvedValueOnce({
				...PUZZLE,
				session: { ...SESSION, elapsedMs: 5000, wrongMoves: 2, hintsUsed: 1 },
			})
			.mockResolvedValueOnce({
				...PUZZLE,
				sessionId: "s2",
				session: { ...SESSION, sessionId: "s2" },
			});

		render(<PuzzleSolver />);
		await waitFor(() =>
			expect(document.querySelector('[data-square="e2"]')).toBeInTheDocument(),
		);

		expect(screen.getByLabelText(/Elapsed/)).toHaveTextContent("0:05");
		expect(screen.getByText("Wrong moves").nextSibling).toHaveTextContent("2");
		expect(screen.getByText("Hints used").nextSibling).toHaveTextContent("1");

		await user.click(
			screen.getAllByRole("button", { name: "Next puzzle" })[0]!,
		);
		await waitFor(() => expect(mocks.next).toHaveBeenCalledTimes(2));
		await waitFor(() =>
			expect(screen.getByLabelText(/Elapsed/)).toHaveTextContent("0:00"),
		);
	});

	it("names the player's colour and themes on the board itself", async () => {
		render(<PuzzleSolver />);
		await screen.findByText(/You are White/);

		const white = screen.getByRole("region", {
			name: "White player details",
		});
		const black = screen.getByRole("region", {
			name: "Black player details",
		});

		expect(within(white).getByText("You")).toBeInTheDocument();
		expect(within(white).getByText("Fork")).toBeInTheDocument();
		expect(within(white).getByText("Mate in 1")).toBeInTheDocument();
		expect(white.className).toContain("board-player-panel--emphasis");
		expect(within(black).getByText("Puzzle")).toBeInTheDocument();
		expect(black.className).not.toContain("board-player-panel--emphasis");
	});

	it("keeps the player's side at the bottom when the puzzle is Black to move", async () => {
		mocks.next.mockResolvedValue({ ...PUZZLE, playerColor: "b" });

		render(<PuzzleSolver />);
		await screen.findByText(/You are Black/);

		const white = screen.getByRole("region", {
			name: "White player details",
		});
		const black = screen.getByRole("region", {
			name: "Black player details",
		});

		expect(within(black).getByText("You")).toBeInTheDocument();
		expect(black.className).toContain("board-player-panel--emphasis");
		expect(within(white).getByText("Puzzle")).toBeInTheDocument();
	});

	it("shows an empty puzzle set instead of a board", async () => {
		const { PuzzleApiError } = await import("@/app/lib/puzzlesApi");
		mocks.next.mockRejectedValue(
			new PuzzleApiError("No puzzles available: run `npm run puzzles:import`"),
		);

		render(<PuzzleSolver />);

		expect(
			await screen.findByText(/No puzzles available/),
		).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
	});
});
