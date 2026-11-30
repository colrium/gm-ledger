import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Chess } from "chess.js";
import { ChessProvider } from "@/app/core/ChessGameContext";
import { api } from "@/app/lib/api";
import { BotApiError } from "@/app/lib/botsApi";
import { gameEndReason } from "@/app/lib/gameEnd";
import { useAccountStore } from "@/app/store/accountStore";
import { BotGame } from "./BotGame";

vi.mock("@/app/lib/auth", () => ({
	getCurrentUserId: () => "user-1",
	authHeaders: () => ({ Authorization: "Bearer test" }),
}));

// The network boundary is mocked: these tests are about the turn guard and
// applying the reply, not about the backend.
const mocks = vi.hoisted(() => ({
	listBots: vi.fn(),
	requestBotMove: vi.fn(),
	buildProfileBot: vi.fn(),
	playSound: vi.fn(),
}));

vi.mock("@/app/lib/moveSound", () => ({
	playMoveSound: mocks.playSound,
}));

vi.mock("@/app/lib/botsApi", () => {
	class BotApiError extends Error {
		readonly status?: number;
		constructor(message: string, status?: number) {
			super(message);
			this.status = status;
		}
	}
	return {
		BotApiError,
		listBots: mocks.listBots,
		requestBotMove: mocks.requestBotMove,
		buildProfileBot: mocks.buildProfileBot,
	};
});

const BOT = {
	id: "club-player",
	label: "Club Player",
	rating: 1500,
	description: "Intermediate club player.",
};

const PROFILE_BOT = {
	id: "profile:rival",
	label: "Rival",
	rating: 1720,
	description: "Plays like Rival.",
};

/** A reply payload; only `san` matters to the turn engine. */
const reply = (san: string) => ({
	botId: BOT.id,
	uci: "",
	san,
	fen: "",
	rating: BOT.rating,
	depth: 6,
});

const createGame = vi.spyOn(api, "createGame");

const fenAfterE4 = (() => {
	const chess = new Chess();
	chess.move("e4");
	return chess.fen();
})();

const fenAfterE5 = (() => {
	const chess = new Chess();
	chess.move("e4");
	chess.move("e5");
	return chess.fen();
})();

function renderBotGame() {
	return render(
		<ChessProvider>
			<BotGame />
		</ChessProvider>,
	);
}

async function clickSquare(user: ReturnType<typeof userEvent.setup>, square: string) {
	const el = document.querySelector(`[data-square="${square}"]`);
	if (!el) throw new Error(`square ${square} is not on the board`);
	await user.click(el as HTMLElement);
}

async function playE4(user: ReturnType<typeof userEvent.setup>) {
	await clickSquare(user, "e2");
	await clickSquare(user, "e4");
}

describe("BotGame", () => {
	beforeAll(() => {
		// jsdom has no layout engine; the move list scrolls itself into view.
		Element.prototype.scrollIntoView = vi.fn();
	});

	beforeEach(() => {
		mocks.listBots.mockReset();
		mocks.requestBotMove.mockReset();
		mocks.listBots.mockResolvedValue([BOT]);
		mocks.buildProfileBot.mockReset();
		mocks.buildProfileBot.mockResolvedValue({ bot: PROFILE_BOT, queued: 0 });
		createGame.mockReset();
		mocks.playSound.mockReset();
		createGame.mockResolvedValue({ id: "saved-game" });
		useAccountStore.setState({
			userId: "user-1",
			accountsOwner: "user-1",
			accounts: [
				{ platform: "CHESS_COM", username: "club-player", accountId: "acc-1" },
			],
		});
	});

	it("asks the bot once per turn and applies its SAN reply", async () => {
		const user = userEvent.setup();
		mocks.requestBotMove.mockResolvedValue({
			botId: BOT.id,
			uci: "e7e5",
			san: "e5",
			fen: fenAfterE5,
			rating: BOT.rating,
			depth: 6,
		});

		renderBotGame();
		await screen.findByRole("combobox");
		await waitFor(() =>
			expect(mocks.playSound).toHaveBeenCalledWith("game_start"),
		);

		await playE4(user);

		await waitFor(() =>
			expect(mocks.requestBotMove).toHaveBeenCalledTimes(1),
		);
		expect(mocks.requestBotMove).toHaveBeenCalledWith(fenAfterE4, BOT.id);

		// The reply lands on the board through chess.js…
		await waitFor(() => expect(screen.getByText("e5")).toBeInTheDocument());
		expect(screen.getByText("e4")).toBeInTheDocument();

		// …and the bot is not asked again for the same turn.
		expect(mocks.requestBotMove).toHaveBeenCalledTimes(1);
	});

	it("discards a reply that arrives after the game is reset", async () => {
		const user = userEvent.setup();
		let resolveReply: (value: unknown) => void = () => {};
		mocks.requestBotMove.mockImplementation(
			() =>
				new Promise((resolve) => {
					resolveReply = resolve;
				}),
		);

		renderBotGame();
		await screen.findByRole("combobox");

		await playE4(user);
		await waitFor(() =>
			expect(mocks.requestBotMove).toHaveBeenCalledTimes(1),
		);

		// New game while the engine is still thinking.
		await user.click(screen.getByRole("button", { name: "New game" }));

		resolveReply({
			botId: BOT.id,
			uci: "e7e5",
			san: "e5",
			fen: fenAfterE5,
			rating: BOT.rating,
			depth: 6,
		});

		// The stale reply is dropped: the board is back at the start.
		await waitFor(() =>
			expect(screen.getByText(/No moves yet/)).toBeInTheDocument(),
		);
		expect(screen.queryByText("e5")).not.toBeInTheDocument();
		expect(mocks.requestBotMove).toHaveBeenCalledTimes(1);
	});

	it("shows the catalog's bot and keeps the board on the player's side", async () => {
		const user = userEvent.setup();
		renderBotGame();

		const select = await screen.findByRole("combobox");
		expect(select).toHaveValue(BOT.id);
		expect(screen.getByText("Intermediate club player.")).toBeInTheDocument();

		// Playing as Black starts a new (bot-first) game and the board stays
		// oriented to the player.
		mocks.requestBotMove.mockResolvedValue({
			botId: BOT.id,
			uci: "e2e4",
			san: "e4",
			fen: fenAfterE4,
			rating: BOT.rating,
			depth: 6,
		});
		await user.click(screen.getByRole("button", { name: "Black" }));

		await waitFor(() =>
			expect(mocks.requestBotMove).toHaveBeenCalledWith(
				expect.stringContaining(" w "),
				BOT.id,
			),
		);
		const board = document.querySelector(".chessboard");
		expect(board?.className).toContain("orientation-b");
	});

	it("saves a finished game with chess.js's end reason, not a fixed checkmate", async () => {
		const user = userEvent.setup();
		// Scholar's mate: e4 e5, Bc4 Nc6, Qh5 Nf6, Qxf7#.
		const replies = ["e5", "Nc6", "Nf6"];
		mocks.requestBotMove.mockImplementation(async () =>
			reply(replies.shift() ?? "a6"),
		);

		renderBotGame();
		await screen.findByRole("combobox");

		await playE4(user);
		await screen.findByText("e5");
		await clickSquare(user, "f1");
		await clickSquare(user, "c4");
		await screen.findByText("Nc6");
		await clickSquare(user, "d1");
		await clickSquare(user, "h5");
		await screen.findByText("Nf6");
		await clickSquare(user, "h5");
		await clickSquare(user, "f7");

		// Mate is on the board, so saving is allowed.
		await screen.findByText("Game over.");
		expect(mocks.playSound).toHaveBeenCalledWith("checkmate");
		const save = screen.getByRole("button", { name: "Save & analyse" });
		await waitFor(() => expect(save).toBeEnabled());
		await user.click(save);

		await waitFor(() => expect(createGame).toHaveBeenCalledTimes(1));
		const payload = createGame.mock.calls[0][0];
		expect(payload.endReason).toBe("checkmate");
		expect(payload.source).toBe("MANUAL");
	});

	it("saves a threefold repetition as a draw, not a checkmate", async () => {
		const user = userEvent.setup();
		// Knight shuffle: the start position occurs a third time after 8 plies.
		const replies = ["Nf6", "Ng8", "Nf6", "Ng8"];
		mocks.requestBotMove.mockImplementation(async () => reply(replies.shift() ?? "Nf6"));

		renderBotGame();
		await screen.findByRole("combobox");

		const waitForReply = (san: string, count: number) =>
			waitFor(() => expect(screen.getAllByText(san)).toHaveLength(count));

		for (let i = 0; i < 2; i++) {
			await clickSquare(user, "g1");
			await clickSquare(user, "f3");
			await waitForReply("Nf6", i + 1);
			await clickSquare(user, "f3");
			await clickSquare(user, "g1");
			await waitForReply("Ng8", i + 1);
		}

		await screen.findByText("Game over.");
		expect(mocks.playSound).toHaveBeenCalledWith("game_end");
		const save = screen.getByRole("button", { name: "Save & analyse" });
		await waitFor(() => expect(save).toBeEnabled());
		await user.click(save);

		await waitFor(() => expect(createGame).toHaveBeenCalledTimes(1));
		expect(createGame.mock.calls[0][0].endReason).toBe("threefold repetition");
	});

	it("saves a resigned game as a resignation", async () => {
		const user = userEvent.setup();
		mocks.requestBotMove.mockResolvedValue(reply("e5"));

		renderBotGame();
		await screen.findByRole("combobox");

		await playE4(user);
		await screen.findByText("e5");
		await user.click(screen.getByRole("button", { name: "Resign" }));
		expect(mocks.playSound).toHaveBeenCalledWith("resign");

		const save = screen.getByRole("button", { name: "Save & analyse" });
		await waitFor(() => expect(save).toBeEnabled());
		await user.click(save);

		await waitFor(() => expect(createGame).toHaveBeenCalledTimes(1));
		expect(createGame.mock.calls[0][0].endReason).toBe("resignation");
	});

	it("lists a profile bot and sends its id unchanged", async () => {
		mocks.listBots.mockResolvedValue([BOT, PROFILE_BOT]);
		mocks.requestBotMove.mockResolvedValue({
			...reply("e5"),
			botId: PROFILE_BOT.id,
		});
		const user = userEvent.setup();

		renderBotGame();
		const select = await screen.findByRole("combobox");
		await screen.findByRole("option", { name: /Rival/ });

		await user.selectOptions(select, PROFILE_BOT.id);
		expect(select).toHaveValue(PROFILE_BOT.id);

		await playE4(user);

		await waitFor(() =>
			expect(mocks.requestBotMove).toHaveBeenCalledWith(
				fenAfterE4,
				PROFILE_BOT.id,
			),
		);
	});

	it("labels profile replies by origin and rebuilds the selected profile in place", async () => {
		mocks.listBots.mockResolvedValue([BOT, PROFILE_BOT]);
		mocks.requestBotMove
			.mockResolvedValueOnce({ ...reply("e5"), botId: PROFILE_BOT.id, source: "tree" })
			.mockResolvedValueOnce({ ...reply("Nf6"), botId: PROFILE_BOT.id, source: "engine" });
		const user = userEvent.setup();

		renderBotGame();
		const select = await screen.findByRole("combobox");
		await user.selectOptions(select, PROFILE_BOT.id);

		await playE4(user);
		await screen.findByText("e5");
		expect(await screen.findByText("From openings")).toBeInTheDocument();

		await clickSquare(user, "g1");
		await clickSquare(user, "f3");
		await screen.findByText("Nf6");
		expect(await screen.findByText("Engine pick")).toBeInTheDocument();
		expect(
			screen.getByText("1 from openings, 1 from the engine."),
		).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Rebuild" }));
		await waitFor(() =>
			expect(mocks.buildProfileBot).toHaveBeenCalledWith("Rival"),
		);
		await screen.findByText(/Rebuilt Rival \(1720 Elo\)/);
		// A rebuild refreshes the profile, it does not restart the game.
		expect(screen.getByText("e5")).toBeInTheDocument();
	});

	it("builds one profile per submit and preselects the result", async () => {
		mocks.listBots.mockResolvedValue([BOT, PROFILE_BOT]);
		let resolveBuild: (value: unknown) => void = () => {};
		mocks.buildProfileBot.mockImplementation(
			() =>
				new Promise((resolve) => {
					resolveBuild = resolve;
				}),
		);
		const user = userEvent.setup();

		renderBotGame();
		const input = await screen.findByLabelText("Username for a profile bot");
		await user.type(input, "rival");
		const build = screen.getByRole("button", { name: "Build" });
		await user.click(build);

		expect(build).toBeDisabled();
		expect(mocks.buildProfileBot).toHaveBeenCalledTimes(1);
		expect(mocks.buildProfileBot).toHaveBeenCalledWith("rival");

		resolveBuild({ bot: PROFILE_BOT, queued: 3 });

		await screen.findByText(/Built Rival \(1720 Elo\)/);
		expect(screen.getByText(/3 games are being analysed/)).toBeInTheDocument();
		expect(screen.getByRole("combobox")).toHaveValue(PROFILE_BOT.id);
		// The catalog was read again, and the form is clear for the next name.
		expect(mocks.listBots).toHaveBeenCalledTimes(2);
		expect(input).toHaveValue("");
	});

	it("shows the backend's reason when the sample is too small", async () => {
		mocks.buildProfileBot.mockRejectedValue(
			new BotApiError("Not enough games for rival: found 2, need 5.", 400),
		);
		const user = userEvent.setup();

		renderBotGame();
		await user.type(
			await screen.findByLabelText("Username for a profile bot"),
			"rival",
		);
		await user.click(screen.getByRole("button", { name: "Build" }));

		expect(
			await screen.findByText(/Not enough games for rival: found 2, need 5\./),
		).toBeInTheDocument();
	});
});

describe("gameEndReason", () => {
	it("is null while the game is running", () => {
		expect(gameEndReason(new Chess())).toBeNull();
	});

	it("names a checkmate from the position", () => {
		const chess = new Chess();
		["e4", "e5", "Bc4", "Nc6", "Qh5", "Nf6", "Qxf7#"].forEach((san) =>
			chess.move(san),
		);
		expect(gameEndReason(chess)).toBe("checkmate");
	});

	it("names stalemate rather than checkmate", () => {
		expect(gameEndReason(new Chess("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1"))).toBe(
			"stalemate",
		);
	});

	it("names a draw by insufficient material", () => {
		expect(gameEndReason(new Chess("8/8/8/4k3/8/8/8/4K3 w - - 0 1"))).toBe(
			"insufficient material",
		);
	});

	it("names a threefold repetition using the move history", () => {
		const chess = new Chess();
		["Nf3", "Nf6", "Ng1", "Ng8", "Nf3", "Nf6", "Ng1", "Ng8"].forEach(
			(san) => chess.move(san),
		);
		expect(chess.isThreefoldRepetition()).toBe(true);
		expect(gameEndReason(chess)).toBe("threefold repetition");
	});

	it("names the fifty-move rule", () => {
		expect(gameEndReason(new Chess("8/8/8/4k3/8/8/8/R3K3 w - - 100 80"))).toBe(
			"fifty-move rule",
		);
	});
});
