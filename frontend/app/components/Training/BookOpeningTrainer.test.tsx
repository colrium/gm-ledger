import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Chess } from "chess.js";
import { STARTING_FEN } from "@/app/core/types";
import { TrainingApiError } from "@/app/lib/trainingApi";
import { BookOpeningTrainer } from "./BookOpeningTrainer";

const mocks = vi.hoisted(() => ({
	next: vi.fn(),
	attempt: vi.fn(),
	overview: vi.fn(),
	openings: vi.fn(),
	families: vi.fn(),
	walkthrough: vi.fn(),
	queue: vi.fn(),
	review: vi.fn(),
}));

vi.mock("@/app/lib/trainingApi", () => {
	class TrainingApiError extends Error {
		readonly status?: number;
		constructor(message: string, status?: number) {
			super(message);
			this.name = "TrainingApiError";
			this.status = status;
		}
	}
	return {
		TrainingApiError,
					trainingApi: {
				next: mocks.next,
				attempt: mocks.attempt,
				overview: mocks.overview,
				openings: mocks.openings,
				families: mocks.families,
				walkthrough: mocks.walkthrough,
				queue: mocks.queue,
				review: mocks.review,
			},
	};
});

const DRILL = {
	id: "o1",
	eco: "C20",
	name: "King's Pawn Game",
	color: "w" as const,
	line: [] as string[],
	fen: STARTING_FEN,
	yourMoveIndex: 0,
	yourMoves: 2,
	plies: 3,
};

const OVERVIEW = {
	attempts: 4,
	correct: 3,
	wrong: 1,
	completed: 1,
	accuracy: 75,
	openingsPractised: 2,
	lines: [
		{
			id: "o1",
			eco: "C20",
			name: "King's Pawn Game",
			plies: 3,
			attempts: 4,
			correct: 3,
			completed: 1,
			lastTrainedAt: "2026-12-05T00:00:00.000Z",
		},
	],
};

const REVIEWED = {
	id: "o1",
	eco: "C20",
	name: "King's Pawn Game",
	color: "w" as const,
	plies: 3,
	yourMoves: 2,
	dueAt: "2026-12-11T00:00:00.000Z",
	lastTrainedAt: null,
	reps: 2,
	lapses: 0,
	lastOutcome: "clean" as const,
	intervalDays: 3,
};

const FAMILIES = [
	{ key: "Ruy Lopez", name: "Ruy Lopez", count: 2 },
	{ key: "Sicilian Defense", name: "Sicilian Defense", count: 1 },
];

const OPENINGS = {
	items: [
		{
			id: "o1",
			eco: "C20",
			name: "King's Pawn Game",
			moves: ["e4", "e5", "Nf3"],
			plies: 3,
			yourMoves: 2,
		},
		{
			id: "o2",
			eco: "C60",
			name: "Ruy Lopez",
			moves: ["e4", "e5", "Bb5"],
			plies: 3,
			yourMoves: 2,
		},
		{
			id: "o4",
			eco: "C60",
			name: "Ruy Lopez",
			moves: ["e4", "e5", "Nf3", "Nc6"],
			plies: 4,
			yourMoves: 2,
		},
	],
	truncated: false,
	approximate: false,
};

const fens = (moves: string[]) => {
	const chess = new Chess();
	for (const move of moves) chess.move(move);
	return chess.fen();
};

const AFTER_E5 = fens(["e4", "e5"]);
const AFTER_NF3 = fens(["e4", "e5", "Nf3"]);

function result(overrides: Record<string, unknown> = {}) {
	return {
		correct: true,
		expected: null,
		line: ["e4", "e5"],
		fen: AFTER_E5,
		completed: false,
		color: "w" as const,
		yourMoves: 2,
		plies: 3,
		...overrides,
	};
}

async function play(
	user: ReturnType<typeof userEvent.setup>,
	from: string,
	to: string,
) {
	for (const square of [from, to]) {
		const el = document.querySelector(`[data-square="${square}"]`);
		if (!el) throw new Error(`square ${square} is not on the board`);
		await user.click(el as HTMLElement);
	}
}

describe("BookOpeningTrainer", () => {
	beforeEach(() => {
		mocks.next.mockReset();
		mocks.attempt.mockReset();
		mocks.overview.mockReset();
		mocks.openings.mockReset();
		mocks.families.mockReset();
		mocks.walkthrough.mockReset();
		mocks.queue.mockReset();
		mocks.review.mockReset();
		mocks.next.mockResolvedValue(DRILL);
		mocks.queue.mockResolvedValue({ items: [], due: 0, nextDueAt: null });
		mocks.review.mockResolvedValue(REVIEWED);
		mocks.overview.mockResolvedValue(OVERVIEW);
		mocks.openings.mockResolvedValue(OPENINGS);
		mocks.families.mockResolvedValue(FAMILIES);
		mocks.walkthrough.mockResolvedValue([
			{ ...OPENINGS.items[1], selected: true },
		]);
	});

	it("advances through the opponent reply after the correct book move", async () => {
		const user = userEvent.setup();
		mocks.attempt.mockResolvedValue(result());

		render(<BookOpeningTrainer />);
		await screen.findAllByText("King's Pawn Game");
		await waitFor(() =>
			expect(document.querySelector('[data-square="e2"]')).toBeInTheDocument(),
		);

		await play(user, "e2", "e4");

		expect(mocks.attempt).toHaveBeenCalledWith("o1", {
			color: "w",
			line: [],
			move: "e4",
		});
		expect(await screen.findByText(/The book reply is e5/)).toBeInTheDocument();
		expect(screen.getByText("1 of 2 of your moves")).toBeInTheDocument();
	});

	it("keeps the position and reveals the book move after a miss", async () => {
		const user = userEvent.setup();
		mocks.attempt.mockResolvedValue(
			result({
				correct: false,
				expected: "e4",
				line: [],
				fen: STARTING_FEN,
				completed: false,
			}),
		);

		render(<BookOpeningTrainer />);
		await screen.findAllByText("King's Pawn Game");
		await waitFor(() =>
			expect(document.querySelector('[data-square="d2"]')).toBeInTheDocument(),
		);

		await play(user, "d2", "d4");

		expect(
			await screen.findByText("The book move is e4. Try again."),
		).toBeInTheDocument();
		expect(screen.getByText("0 of 2 of your moves")).toBeInTheDocument();
	});

	it("reports a finished line and offers the next one", async () => {
		const user = userEvent.setup();
		mocks.attempt.mockResolvedValue(
			result({
				line: ["e4", "e5", "Nf3"],
				fen: AFTER_NF3,
				completed: true,
			}),
		);

		render(<BookOpeningTrainer />);
		await screen.findAllByText("King's Pawn Game");
		await waitFor(() =>
			expect(document.querySelector('[data-square="e2"]')).toBeInTheDocument(),
		);

		await play(user, "e2", "e4");

		expect(await screen.findByText("Book line complete.")).toBeInTheDocument();
		expect(mocks.overview).toHaveBeenCalledTimes(2);
	});

	it("shows the backend message when no line can load", async () => {
		mocks.next.mockRejectedValue(new Error("No book openings are stored yet"));

		render(<BookOpeningTrainer />);

		expect(
			await screen.findByText(
				"Could not load a book opening. Is the backend running?",
			),
		).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
	});

	it("trains the opening you choose from a family", async () => {
		const user = userEvent.setup();
		mocks.next.mockResolvedValue({
			...DRILL,
			id: "o2",
			eco: "C60",
			name: "Ruy Lopez",
		});

		render(<BookOpeningTrainer />);
		await waitFor(() =>
			expect(document.querySelector('[data-square="e2"]')).toBeInTheDocument(),
		);

		await user.click(screen.getByRole("button", { name: "Choose" }));
		await user.click(
			await screen.findByRole("button", { name: "Ruy Lopez, 2 lines" }),
		);
		expect(
			await screen.findByRole("option", {
				name: "C60 Ruy Lopez: 1. e4 e5 2. Bb5",
			}),
		).toBeInTheDocument();
		expect(screen.getByText("1. e4 e5 2. Bb5")).toBeInTheDocument();
		expect(screen.getByText("1. e4 e5 2. Nf3 Nc6")).toBeInTheDocument();
		expect(mocks.openings).toHaveBeenCalledWith("w", "Ruy Lopez");

		await user.click(
			screen.getByRole("option", {
				name: "C60 Ruy Lopez: 1. e4 e5 2. Bb5",
			}),
		);

		expect(
			await screen.findByText("Opening walkthrough"),
		).toBeInTheDocument();
		expect(mocks.walkthrough).toHaveBeenCalledWith("o2", "w");

		await user.click(
			screen.getByRole("button", { name: "Practise this line" }),
		);

		await waitFor(() =>
			expect(mocks.next).toHaveBeenLastCalledWith("w", "o2"),
		);
		expect(await screen.findByText("C60 Ruy Lopez")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Random" })).toBeInTheDocument();
	});

	it("trains a practised line again from Your practice", async () => {
		const user = userEvent.setup();
		mocks.overview.mockResolvedValue({
			...OVERVIEW,
			lines: [
				{
					id: "o9",
					eco: "C60",
					name: "Ruy Lopez",
					plies: 5,
					attempts: 2,
					correct: 1,
					completed: 0,
					lastTrainedAt: null,
				},
			],
		});

		render(<BookOpeningTrainer />);
		await screen.findAllByText("King's Pawn Game");

		await user.click(
			screen.getByRole("button", { name: "Train Ruy Lopez again" }),
		);

		await waitFor(() =>
			expect(mocks.next).toHaveBeenLastCalledWith("w", "o9"),
		);
		expect(await screen.findByText("C60 Ruy Lopez")).toBeInTheDocument();
	});

	it("browses opening families and switches to ECO grouping", async () => {
		const user = userEvent.setup();
		mocks.families.mockImplementation((_color: string, by: string) =>
			Promise.resolve(
				by === "eco" ? [{ key: "C60", name: "C60", count: 2 }] : FAMILIES,
			),
		);

		render(<BookOpeningTrainer />);
		await screen.findAllByText("King's Pawn Game");

		await user.click(screen.getByRole("button", { name: "Choose" }));

		expect(
			await screen.findByRole("button", { name: "Sicilian Defense, 1 line" }),
		).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "ECO" }));

		await waitFor(() =>
			expect(mocks.families).toHaveBeenLastCalledWith("w", "eco"),
		);
		expect(
			await screen.findByRole("button", { name: "C60, 2 lines" }),
		).toBeInTheDocument();
	});

	it("searches the picker by name", async () => {
		const user = userEvent.setup();

		render(<BookOpeningTrainer />);
		await screen.findAllByText("King's Pawn Game");

		await user.click(screen.getByRole("button", { name: "Choose" }));
		await screen.findByRole("button", { name: /Ruy Lopez, 2 lines/ });

		await user.type(screen.getByLabelText("Search book openings"), "ruy");

		await waitFor(() =>
			expect(mocks.openings).toHaveBeenLastCalledWith("w", "ruy"),
		);
	});

	it("says when a search only found close names", async () => {
		const user = userEvent.setup();
		mocks.openings.mockResolvedValue({
			...OPENINGS,
			approximate: true,
		});

		render(<BookOpeningTrainer />);
		await screen.findAllByText("King's Pawn Game");

		await user.click(screen.getByRole("button", { name: "Choose" }));
		await user.type(screen.getByLabelText("Search book openings"), "sisilian");

		expect(
			await screen.findByText(/No exact name match/),
		).toBeInTheDocument();
		expect(
			screen.getByRole("option", {
				name: "C60 Ruy Lopez: 1. e4 e5 2. Bb5",
			}),
		).toBeInTheDocument();
	});

	it("clears a chosen opening back to a random line", async () => {
		const user = userEvent.setup();

		render(<BookOpeningTrainer />);
		await screen.findAllByText("King's Pawn Game");

		await user.click(screen.getByRole("button", { name: "Choose" }));
		await user.click(
			await screen.findByRole("button", { name: "Ruy Lopez, 2 lines" }),
		);
		await user.click(
			await screen.findByRole("option", {
				name: "C60 Ruy Lopez: 1. e4 e5 2. Bb5",
			}),
		);
		await user.click(
			await screen.findByRole("button", { name: "Practise this line" }),
		);
		await waitFor(() =>
			expect(mocks.next).toHaveBeenLastCalledWith("w", "o2"),
		);

		await user.click(screen.getByRole("button", { name: "Random" }));

		await waitFor(() =>
			expect(mocks.next).toHaveBeenLastCalledWith("w", undefined),
		);
		expect(screen.getByText("Any opening (random)")).toBeInTheDocument();
	});

	it("starts a due review line in its own colour without the walkthrough", async () => {
		const user = userEvent.setup();
		mocks.queue.mockResolvedValue({
			items: [
				{
					id: "o2",
					eco: "C60",
					name: "Ruy Lopez",
					color: "b",
					plies: 4,
					yourMoves: 2,
					dueAt: "2026-12-05T00:00:00.000Z",
					lastTrainedAt: null,
					reps: 1,
					lapses: 0,
					lastOutcome: "miss",
				},
			],
			due: 1,
			nextDueAt: null,
		});
		mocks.next.mockResolvedValue({
			...DRILL,
			id: "o2",
			color: "b",
			name: "Ruy Lopez",
		});

		render(<BookOpeningTrainer />);
		await user.click(
			await screen.findByRole("button", {
				name: "Start Ruy Lopez as Black",
			}),
		);

		await waitFor(() =>
			expect(mocks.next).toHaveBeenLastCalledWith("b", "o2"),
		);
		expect(mocks.walkthrough).not.toHaveBeenCalled();
		expect(
			await screen.findByText(/You are Black\./),
		).toBeInTheDocument();
	});
	it("posts one review for a finished pass and says when it returns", async () => {
		const user = userEvent.setup();
		mocks.attempt.mockResolvedValue(
			result({
				line: ["e4", "e5", "Nf3"],
				fen: AFTER_NF3,
				completed: true,
			}),
		);

		render(<BookOpeningTrainer />);
		await screen.findAllByText("King's Pawn Game");
		await waitFor(() =>
			expect(document.querySelector('[data-square="e2"]')).toBeInTheDocument(),
		);

		await play(user, "e2", "e4");

		expect(mocks.review).toHaveBeenCalledTimes(1);
		expect(mocks.review).toHaveBeenCalledWith("o1", {
			color: "w",
			wrong: 0,
			completed: true,
		});
		expect(
			await screen.findByText(/Line done\. Back in 3 days\./),
		).toBeInTheDocument();
		// The queue is read again so the finished line leaves it.
		await waitFor(() => expect(mocks.queue).toHaveBeenCalledTimes(2));
	});

	it("posts an unfinished pass with the miss count when leaving", async () => {
		const user = userEvent.setup();
		mocks.attempt.mockResolvedValue(
			result({ correct: false, expected: "e4", line: [] }),
		);

		render(<BookOpeningTrainer />);
		await screen.findAllByText("King's Pawn Game");
		await waitFor(() =>
			expect(document.querySelector('[data-square="d2"]')).toBeInTheDocument(),
		);

		await play(user, "d2", "d4");
		await screen.findByText("The book move is e4. Try again.");
		await user.click(screen.getByRole("button", { name: "Next line" }));

		expect(mocks.review).toHaveBeenCalledTimes(1);
		expect(mocks.review).toHaveBeenCalledWith("o1", {
			color: "w",
			wrong: 1,
			completed: false,
		});
		await waitFor(() => expect(mocks.queue).toHaveBeenCalledTimes(2));
	});

	it("does not post a pass with no move on the board", async () => {
		const user = userEvent.setup();

		render(<BookOpeningTrainer />);
		await screen.findAllByText("King's Pawn Game");
		await user.click(screen.getByRole("button", { name: "Next line" }));

		await waitFor(() =>
			expect(mocks.next).toHaveBeenLastCalledWith("w", undefined),
		);
		expect(mocks.review).not.toHaveBeenCalled();
	});

	it("never posts the same pass twice", async () => {
		const user = userEvent.setup();
		mocks.attempt.mockResolvedValue(
			result({
				line: ["e4", "e5", "Nf3"],
				fen: AFTER_NF3,
				completed: true,
			}),
		);

		render(<BookOpeningTrainer />);
		await screen.findAllByText("King's Pawn Game");
		await waitFor(() =>
			expect(document.querySelector('[data-square="e2"]')).toBeInTheDocument(),
		);

		await play(user, "e2", "e4");
		await screen.findByText(/Line done\./);
		await user.click(screen.getByRole("button", { name: "Next line" }));

		await waitFor(() => expect(mocks.next).toHaveBeenCalledTimes(2));
		expect(mocks.review).toHaveBeenCalledTimes(1);
	});

	it("keeps the panel usable when the review is rejected", async () => {
		const user = userEvent.setup();
		mocks.attempt.mockResolvedValue(
			result({
				line: ["e4", "e5", "Nf3"],
				fen: AFTER_NF3,
				completed: true,
			}),
		);
		mocks.review.mockRejectedValue(
			new TrainingApiError("Review was rejected.", 500),
		);

		render(<BookOpeningTrainer />);
		await screen.findAllByText("King's Pawn Game");
		await waitFor(() =>
			expect(document.querySelector('[data-square="e2"]')).toBeInTheDocument(),
		);

		await play(user, "e2", "e4");
		expect(await screen.findByText("Review was rejected.")).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Next line" }));
		await waitFor(() => expect(mocks.next).toHaveBeenCalledTimes(2));
		expect(mocks.review).toHaveBeenCalledTimes(1);
	});

	it("offers the next due line once the queue has one", async () => {
		const user = userEvent.setup();
		mocks.queue.mockResolvedValue({
			items: [
				{
					id: "o2",
					eco: "C60",
					name: "Ruy Lopez",
					color: "b",
					plies: 4,
					yourMoves: 2,
					dueAt: "2026-12-05T00:00:00.000Z",
					lastTrainedAt: null,
					reps: 1,
					lapses: 0,
					lastOutcome: "miss",
				},
			],
			due: 1,
			nextDueAt: null,
		});

		render(<BookOpeningTrainer />);
		await screen.findAllByText("King's Pawn Game");

		await user.click(
			await screen.findByRole("button", { name: "Next due line" }),
		);

		await waitFor(() =>
			expect(mocks.next).toHaveBeenLastCalledWith("b", "o2"),
		);
	});
	// A search, a family, a walkthrough and a drill in one test: the parallel
	// full-suite run needs more than vitest's 5s default.
}, 15000);
