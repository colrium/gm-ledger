import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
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

describe("OpeningWalkthrough", () => {
	beforeEach(() => {
		mocks.walkthrough.mockReset();
		mocks.walkthrough.mockResolvedValue([MORPHY, BERLIN]);
	});

	it("shows the selected line and practises it", async () => {
		const user = userEvent.setup();
		const { onPractise } = setup();

		await user.click(
			await screen.findByRole("button", { name: "Practise this line" }),
		);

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
		await screen.findByRole("button", { name: "Practise this line" });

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
		await screen.findByRole("button", { name: "Practise this line" });

		await user.click(
			screen.getByRole("button", { name: /C65 Ruy Lopez: Berlin/ }),
		);
		await user.click(screen.getByRole("button", { name: "Pause" }));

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

		await user.click(
			await screen.findByRole("button", { name: "Pause" }),
		);
		const moveBefore = screen.getByText(/^Move \d of 6$/).textContent;

		await user.click(screen.getByRole("button", { name: "Next move" }));

		await waitFor(() =>
			expect(screen.getByText(/^Move \d of 6$/).textContent).not.toBe(
				moveBefore,
			),
		);
		await user.click(screen.getByRole("button", { name: "Previous move" }));
		expect(screen.getByText(/^Move \d of 6$/).textContent).toBe(moveBefore);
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
});
