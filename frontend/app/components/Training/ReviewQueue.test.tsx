import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ReviewQueue, dueLabel } from "./ReviewQueue";

const mocks = vi.hoisted(() => ({ queue: vi.fn() }));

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
		trainingApi: { queue: mocks.queue },
	};
});

const DAY_MS = 24 * 60 * 60 * 1000;

function item(overrides: Record<string, unknown> = {}) {
	return {
		id: "o1",
		eco: "B20",
		name: "Sicilian Defense",
		color: "b" as const,
		plies: 4,
		yourMoves: 2,
		dueAt: null as string | null,
		lastTrainedAt: "2026-12-01T00:00:00.000Z",
		reps: 1,
		lapses: 0,
		lastOutcome: "clean" as const,
		...overrides,
	};
}

describe("ReviewQueue", () => {
	beforeEach(() => {
		mocks.queue.mockReset();
	});

	it("renders the due rows in the order the server sent them", async () => {
		mocks.queue.mockResolvedValue({
			items: [
				item({ id: "o1", name: "Sicilian Defense", color: "b" }),
				item({ id: "o2", eco: "C50", name: "Italian Game", color: "w" }),
			],
			due: 2,
			nextDueAt: null,
		});

		render(<ReviewQueue onStart={() => {}} />);

		const rows = await screen.findAllByRole("button", { name: /^Start / });
		expect(rows.map((row) => row.getAttribute("aria-label"))).toEqual([
			"Start Sicilian Defense as Black",
			"Start Italian Game as White",
		]);
	});

	it("says when a line fell due and when it was never reviewed", async () => {
		const overdue = new Date(
			Date.now() - 3 * DAY_MS - 60_000,
		).toISOString();
		mocks.queue.mockResolvedValue({
			items: [
				item({ dueAt: overdue }),
				item({ id: "o2", name: "Italian Game", color: "w" }),
			],
			due: 2,
			nextDueAt: null,
		});

		render(<ReviewQueue onStart={() => {}} />);

		expect(await screen.findByText(/due 3 days ago/)).toBeInTheDocument();
		expect(screen.getByText(/never reviewed/)).toBeInTheDocument();
	});

	it("names the next return date when nothing is due", async () => {
		mocks.queue.mockResolvedValue({
			items: [],
			due: 0,
			nextDueAt: "2026-12-09T09:00:00.000Z",
		});

		render(<ReviewQueue onStart={() => {}} />);

		expect(await screen.findByText("Nothing due.")).toBeInTheDocument();
		expect(
			screen.getByText(/The next line returns 9 Dec 2026\./),
		).toBeInTheDocument();
	});

	it("offers Retry when the queue fails to load", async () => {
		const user = userEvent.setup();
		mocks.queue
			.mockRejectedValueOnce(new Error("boom"))
			.mockResolvedValueOnce({ items: [], due: 0, nextDueAt: null });

		render(<ReviewQueue onStart={() => {}} />);

		expect(await screen.findByRole("alert")).toHaveTextContent(
			"Could not load the review queue. Is the backend running?",
		);

		await user.click(screen.getByRole("button", { name: "Retry" }));

		expect(await screen.findByText("Nothing due.")).toBeInTheDocument();
		expect(mocks.queue).toHaveBeenCalledTimes(2);
	});

	it("starts the row it was asked to start", async () => {
		const user = userEvent.setup();
		const onStart = vi.fn();
		const row = item();
		mocks.queue.mockResolvedValue({ items: [row], due: 1, nextDueAt: null });

		render(<ReviewQueue onStart={onStart} />);

		await user.click(
			await screen.findByRole("button", {
				name: "Start Sicilian Defense as Black",
			}),
		);

		expect(onStart).toHaveBeenCalledWith(row);
	});
});

describe("dueLabel", () => {
	const NOW = Date.parse("2026-12-08T12:00:00.000Z");

	it("reads a null date as never reviewed", () => {
		expect(dueLabel(null, NOW)).toBe("never reviewed");
	});

	it("counts whole days and hours in the past", () => {
		expect(dueLabel("2026-12-05T12:00:00.000Z", NOW)).toBe("due 3 days ago");
		expect(dueLabel("2026-12-07T12:00:00.000Z", NOW)).toBe("due 1 day ago");
		expect(dueLabel("2026-12-08T07:00:00.000Z", NOW)).toBe("due 5 hours ago");
		expect(dueLabel("2026-12-08T11:45:00.000Z", NOW)).toBe("due just now");
	});
});
