import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ReviewTrainer } from "./ReviewTrainer";

const mocks = vi.hoisted(() => ({
	due: vi.fn(),
	attempt: vi.fn(),
	hint: vi.fn(),
}));

vi.mock("@/app/lib/reviewApi", () => {
	class ReviewApiError extends Error {
		readonly status?: number;
		constructor(message: string, status?: number) {
			super(message);
			this.name = "ReviewApiError";
			this.status = status;
		}
	}
	return {
		ReviewApiError,
		reviewApi: {
			due: mocks.due,
			attempt: mocks.attempt,
			hint: mocks.hint,
		},
	};
});

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

function card(overrides: Record<string, unknown> = {}) {
	return {
		id: "c1",
		fenBefore: START,
		sideToMove: "w" as const,
		dueAt: "2026-11-30T08:00:00.000Z",
		interval: 1,
		ease: 2.5,
		lapses: 0,
		reps: 0,
		hintLevel: 0,
		source: "game" as const,
		gameId: "g1",
		san: "a3",
		ply: 0,
		classification: "BLUNDER",
		...overrides,
	};
}

function attempt(overrides: Record<string, unknown> = {}) {
	return {
		correct: false,
		expected: { uci: "g1f3", san: "Nf3" },
		pv: ["Nf3"],
		interval: 1,
		ease: 2.3,
		lapses: 1,
		reps: 0,
		dueAt: "2026-12-01T08:00:00.000Z",
		...overrides,
	};
}

async function clickSquare(user: ReturnType<typeof userEvent.setup>, square: string) {
	const el = document.querySelector(`[data-square="${square}"]`);
	if (!el) throw new Error(`square ${square} is not on the board`);
	await user.click(el as HTMLElement);
}

async function play(user: ReturnType<typeof userEvent.setup>, from: string, to: string) {
	await clickSquare(user, from);
	await clickSquare(user, to);
}

describe("ReviewTrainer", () => {
	beforeEach(() => {
		mocks.due.mockReset();
		mocks.attempt.mockReset();
		mocks.hint.mockReset();
		mocks.due.mockResolvedValue({ data: [card()], total: 1 });
	});

	it("refuses a wrong move without advancing the board", async () => {
		const user = userEvent.setup();
		mocks.attempt.mockResolvedValue(attempt());

		render(<ReviewTrainer />);
		await waitFor(() =>
			expect(document.querySelector('[data-square="a2"]')).toBeInTheDocument(),
		);

		await play(user, "a2", "a3");

		await waitFor(() =>
			expect(mocks.attempt).toHaveBeenCalledWith("c1", {
				fen: START,
				move: "a2a3",
			}),
		);
		expect(
			await screen.findByText("Not the move. This card comes back tomorrow."),
		).toBeInTheDocument();
		// The pawn is still on a2: the position never advanced.
		expect(
			document.querySelector('[data-square="a2"]')?.getAttribute("aria-label"),
		).toBe("2 White pawn on a2");
	});

	it("shows the engine line after a pass and advances to the next card", async () => {
		const user = userEvent.setup();
		mocks.due.mockResolvedValue({
			data: [card(), card({ id: "c2" })],
			total: 2,
		});
		mocks.attempt.mockResolvedValue(
			attempt({
				correct: true,
				pv: ["Nf3", "Nf6"],
				interval: 3,
				ease: 2.6,
				lapses: 0,
				reps: 1,
				dueAt: "2026-12-03T08:00:00.000Z",
			}),
		);

		render(<ReviewTrainer />);
		await waitFor(() =>
			expect(document.querySelector('[data-square="g1"]')).toBeInTheDocument(),
		);

		await play(user, "g1", "f3");

		expect(await screen.findByText("Correct.")).toBeInTheDocument();
		expect(screen.getByText(/then Nf6/)).toBeInTheDocument();
		expect(screen.getByText("Passed. Interval is now 3 days.")).toBeInTheDocument();

		await user.click(screen.getAllByRole("button", { name: "Next card" })[0]!);
		expect(screen.getByText("Review card 2 of 2")).toBeInTheDocument();
	});

	it("requests one hint per click and highlights the returned square", async () => {
		const user = userEvent.setup();
		mocks.hint.mockResolvedValue({
			level: 1,
			text: "Look at your knight on g1: it has a stronger move.",
			square: "g1",
		});

		render(<ReviewTrainer />);
		await waitFor(() =>
			expect(document.querySelector('[data-square="g1"]')).toBeInTheDocument(),
		);

		await user.click(screen.getByRole("button", { name: /^Hint/ }));

		expect(
			await screen.findByText(/Look at your knight on g1/),
		).toBeInTheDocument();
		expect(mocks.hint).toHaveBeenCalledTimes(1);
		expect(mocks.hint).toHaveBeenCalledWith("c1");
		expect(
			document
				.querySelector('[data-square="g1"]')
				?.className.includes("square-hint"),
		).toBe(true);
		expect(screen.getByRole("button", { name: /^Hint/ })).toHaveTextContent(
			"1 left",
		);
	});

	it("shows an honest empty state when nothing is due", async () => {
		mocks.due.mockResolvedValue({ data: [], total: 0 });

		render(<ReviewTrainer />);

		expect(await screen.findByText("Nothing due")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /^Hint/ })).toBeNull();
	});
});
