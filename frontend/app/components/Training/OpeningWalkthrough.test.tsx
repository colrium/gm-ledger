import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { OpeningWalkthrough } from "./OpeningWalkthrough";

const mocks = vi.hoisted(() => ({
	walkthrough: vi.fn(),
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
		trainingApi: { walkthrough: mocks.walkthrough },
	};
});

const MORPHY = {
	id: "morphy",
	eco: "C70",
	name: "Ruy Lopez: Morphy",
	moves: ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6"],
	plies: 6,
	yourMoves: 3,
	selected: true,
	divergesAtPly: -1,
	divergesWith: null,
};

const BERLIN = {
	id: "berlin",
	eco: "C65",
	name: "Ruy Lopez: Berlin",
	moves: ["e4", "e5", "Nf3", "Nc6", "Bb5", "Nf6"],
	plies: 6,
	yourMoves: 3,
	selected: false,
	divergesAtPly: 5,
	divergesWith: "Nf6",
};

const OPENING = {
	id: "morphy",
	eco: "C70",
	name: "Ruy Lopez: Morphy",
	moves: ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6"],
	plies: 6,
	yourMoves: 3,
};

function setup(overrides: Record<string, unknown> = {}) {
	const onPractise = vi.fn();
	const onCancel = vi.fn();
	render(
		<OpeningWalkthrough
			opening={OPENING}
			color="w"
			onPractise={onPractise}
			onCancel={onCancel}
			{...overrides}
		/>,
	);
	return { onPractise, onCancel };
}

/** The API answer renders the panel; give it more than the 1s default under a
 *  full-suite run. */
function loaded() {
	return screen.findByRole(
		"button",
		{ name: "Practise this line" },
		{ timeout: 5000 },
	);
}

describe("OpeningWalkthrough", () => {
	beforeEach(() => {
		mocks.walkthrough.mockReset();
		mocks.walkthrough.mockResolvedValue([MORPHY, BERLIN]);
	});

	it("shows the selected line and practises it", async () => {
		const user = userEvent.setup();
		const { onPractise } = setup();

		await user.click(await loaded());

		expect(mocks.walkthrough).toHaveBeenCalledWith("morphy", "w");
		expect(
			screen.getByText("1. e4 e5 2. Nf3 Nc6 3. Bb5 a6"),
		).toBeInTheDocument();
		expect(onPractise).toHaveBeenCalledWith(
			expect.objectContaining({ id: "morphy" }),
		);
	});

	it("switches to another variation and practises that one", async () => {
		const user = userEvent.setup();
		const { onPractise } = setup();
		await loaded();

		await user.click(
			screen.getByRole("button", { name: /C65 Ruy Lopez: Berlin/ }),
		);

		expect(
			screen.getByText("1. e4 e5 2. Nf3 Nc6 3. Bb5 Nf6"),
		).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Practise this line" }));

		expect(onPractise).toHaveBeenCalledWith(
			expect.objectContaining({ id: "berlin" }),
		);
	});

	it("names the variation at the move where it leaves the chosen line", async () => {
		const user = userEvent.setup();
		setup();
		await loaded();

		await user.click(
			screen.getByRole("button", { name: /C65 Ruy Lopez: Berlin/ }),
		);
		await user.click(screen.getByRole("button", { name: "Pause" }));
		// Only read the board once pausing has actually stopped the clock.
		await screen.findByRole("button", { name: "Play" });

		expect(
			screen.getByText(/Same as the chosen line until/),
		).toHaveTextContent("3... Nf6");

		for (let i = 0; i < 6; i++) {
			await user.click(screen.getByRole("button", { name: "Next move" }));
		}

		const badge = await screen.findByText("Diverges");
		expect(badge.closest("[aria-live]")).toHaveTextContent(
			"3... Nf6 starts Ruy Lopez: Berlin (C65)",
		);
	});

	it("plays the line and lets you step and pause it", async () => {
		const user = userEvent.setup();
		setup();

		await user.click(await screen.findByRole("button", { name: "Pause" }));
		// The clock only stops once React applies the paused state, so wait for
		// the Play action before reading the counter: otherwise a step can land
		// between the read and the click under load.
		await screen.findByRole("button", { name: "Play" });
		const moveBefore = screen.getByText(/^Move \d of 6$/).textContent;

		await user.click(screen.getByRole("button", { name: "Next move" }));

		await waitFor(() =>
			expect(screen.getByText(/^Move \d of 6$/).textContent).not.toBe(
				moveBefore,
			),
		);
		await user.click(screen.getByRole("button", { name: "Previous move" }));
		await waitFor(() =>
			expect(screen.getByText(/^Move \d of 6$/).textContent).toBe(moveBefore),
		);
	});

	it("steps and pauses with the keyboard", async () => {
		const user = userEvent.setup();
		setup();
		await loaded();

		await user.keyboard(" ");
		expect(
			await screen.findByRole("button", { name: "Play" }),
		).toBeInTheDocument();
		const moveBefore = screen.getByText(/^Move \d of 6$/).textContent;

		await user.keyboard("{ArrowRight}");
		await waitFor(() =>
			expect(screen.getByText(/^Move \d of 6$/).textContent).not.toBe(
				moveBefore,
			),
		);
		await user.keyboard("{ArrowLeft}");
		await waitFor(() =>
			expect(screen.getByText(/^Move \d of 6$/).textContent).toBe(moveBefore),
		);

		await user.keyboard(" ");
		expect(
			await screen.findByRole("button", { name: "Pause" }),
		).toBeInTheDocument();
	});

	it("gives a half speed option for a long line", async () => {
		const user = userEvent.setup();
		setup();
		await loaded();

		await user.click(
			screen.getByRole("button", { name: "Playback speed: 1x" }),
		);
		expect(
			screen.getByRole("button", { name: "Playback speed: 0.5x" }),
		).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Pause" }));
		await screen.findByRole("button", { name: "Play" });
		const moveBefore = screen.getByText(/^Move \d of 6$/).textContent;
		await user.click(screen.getByRole("button", { name: "Play" }));

		// 1x steps after 900ms and 0.5x needs 1800ms, so the board holds still
		// past the point where the fast pace would have moved on.
		await new Promise((resolve) => setTimeout(resolve, 1_100));
		expect(screen.getByText(/^Move \d of 6$/).textContent).toBe(moveBefore);

		await waitFor(
			() =>
				expect(screen.getByText(/^Move \d of 6$/).textContent).not.toBe(
					moveBefore,
				),
			{ timeout: 2_000 },
		);
	});

	it("moves on to the next variation when a line finishes", async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		try {
			setup();
			expect(await screen.findByText("Variation 1 of 2")).toBeInTheDocument();

			// One act per ply: the next timer is only scheduled after React has
			// applied the previous step, so a single long jump would stop at ply 1.
			const tick = async (ms: number) => {
				await act(async () => {
					await vi.advanceTimersByTimeAsync(ms);
				});
			};
			for (let i = 0; i < 6; i++) await tick(900);
			await tick(1_600);

			expect(screen.getByText("Variation 2 of 2")).toBeInTheDocument();
			expect(
				screen.getByText("1. e4 e5 2. Nf3 Nc6 3. Bb5 Nf6"),
			).toBeInTheDocument();
			expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();

			// The last line settles instead of offering a Pause with nothing to
			// play: the tour is over and Replay is the only action left.
			for (let i = 0; i < 6; i++) await tick(900);
			await tick(1_600);
			expect(
				screen.getByRole("button", { name: "Replay" }),
			).toBeInTheDocument();
		} finally {
			vi.useRealTimers();
		}
	});

	it("keeps a paused tour where it is and offers the next variation", async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		try {
			setup();
			await screen.findByText("Variation 1 of 2");
			const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

			await user.click(screen.getByRole("button", { name: "Pause" }));
			for (let i = 0; i < 6; i++) {
				await user.click(screen.getByRole("button", { name: "Next move" }));
			}

			expect(
				screen.getByRole("button", { name: "Next variation" }),
			).toBeInTheDocument();
			await act(async () => {
				await vi.advanceTimersByTimeAsync(4_000);
			});
			expect(screen.getByText("Variation 1 of 2")).toBeInTheDocument();

			await user.click(
				screen.getByRole("button", { name: "Next variation" }),
			);
			expect(screen.getByText("Variation 2 of 2")).toBeInTheDocument();
		} finally {
			vi.useRealTimers();
		}
	});

	it("reports a load failure and offers another line", async () => {
		const user = userEvent.setup();
		mocks.walkthrough.mockRejectedValue(new Error("offline"));
		const { onCancel } = setup();

		expect(
			await screen.findByText("Could not load the variations for this line."),
		).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Choose another" }));
		expect(onCancel).toHaveBeenCalled();
	});

	it("retries a failed load on the same line", async () => {
		const user = userEvent.setup();
		mocks.walkthrough.mockRejectedValueOnce(new Error("offline"));
		mocks.walkthrough.mockResolvedValue([MORPHY, BERLIN]);
		setup();

		expect(
			await screen.findByText("Could not load the variations for this line."),
		).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Retry" }));

		expect(await loaded()).toBeInTheDocument();
		expect(
			screen.getByText("1. e4 e5 2. Nf3 Nc6 3. Bb5 a6"),
		).toBeInTheDocument();
		expect(mocks.walkthrough).toHaveBeenCalledTimes(2);
		expect(mocks.walkthrough).toHaveBeenLastCalledWith("morphy", "w");
	});
	// The suite runs files in parallel and the jsdom environment is the slow
	// part on this machine; a multi-click walkthrough needs more than 5s.
}, 15000);
