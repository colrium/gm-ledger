import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Chess } from "chess.js";
import { ChessProvider } from "@/app/core/ChessGameContext";
import { api } from "@/app/lib/api";
import { BotApiError, type BotBuildJob } from "@/app/lib/botsApi";
import { gameEndReason } from "@/app/lib/gameEnd";
import { useAccountStore } from "@/app/store/accountStore";
import { BotGame } from "./BotGame";

vi.mock("@/app/lib/auth", () => ({
	getCurrentUserId: () => "user-1",
	authHeaders: () => ({ Authorization: "Bearer test" }),
}));

// The network boundary is mocked: these tests are about the turn guard and
// applying the reply, not about the backend.
const mocks = vi.hoisted(() => {
	const handlers = new Map<string, (payload: unknown) => void>();
	return {
		listBots: vi.fn(),
		requestBotMove: vi.fn(),
		commentOnMove: vi.fn(),
		suggestMove: vi.fn(),
		startProfileBuild: vi.fn(),
		getProfileBuild: vi.fn(),
		renameProfileBot: vi.fn(),
		deleteProfileBot: vi.fn(),
		requestOverSocket: vi.fn(),
		playSound: vi.fn(),
		handlers,
		emit: (event: string, payload: unknown) =>
			handlers.get(event)?.(payload),
	};
});

// A connected socket that records its listeners, so a test can relay the
// backend's build stages without a real network connection.
vi.mock("@/app/utils/socket", () => {
	const socket = {
		connected: true,
		on: (event: string, handler: (payload: unknown) => void) => {
			mocks.handlers.set(event, handler);
			return socket;
		},
		off: (event: string) => {
			mocks.handlers.delete(event);
			return socket;
		},
	};
	return {
		ensureSocket: () => socket,
		requestOverSocket: mocks.requestOverSocket,
	};
});

vi.mock("@/app/lib/moveSound", () => ({
	playMoveSound: mocks.playSound,
}));

vi.mock("@/app/lib/coachApi", () => {
	class CoachApiError extends Error {
		readonly status?: number;
		constructor(message: string, status?: number) {
			super(message);
			this.name = "CoachApiError";
			this.status = status;
		}
	}
	return {
		CoachApiError,
		commentOnMove: mocks.commentOnMove,
		suggestMove: mocks.suggestMove,
	};
});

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
		startProfileBuild: mocks.startProfileBuild,
		getProfileBuild: mocks.getProfileBuild,
		renameProfileBot: mocks.renameProfileBot,
		deleteProfileBot: mocks.deleteProfileBot,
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
	editable: true,
};

const SHARED_BOT = {
	id: "profile:grandmaster",
	label: "Grandmaster",
	rating: 2500,
	description: "Plays like Grandmaster.",
	shared: true,
};

/** A build job payload; the socket and the route share this shape. */
const job = (partial: Partial<BotBuildJob> = {}): BotBuildJob => ({
	jobId: "job-1",
	username: "rival",
	stage: "searching",
	message: "Searching the archive for rival",
	imported: 0,
	platform: null,
	analysed: null,
	bot: null,
	queued: 0,
	error: null,
	done: false,
	...partial,
});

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

function renderCoachGame() {
	return render(
		<ChessProvider>
			<BotGame withCoach />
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
		mocks.commentOnMove.mockReset();
		mocks.suggestMove.mockReset();
		mocks.commentOnMove.mockImplementation(
			async (_fen: string, san: string) => ({
				san,
				uci: "",
				classification: san === "e4" ? "BEST" : "GOOD",
				centipawnLoss: san === "e4" ? 0 : 12,
				evalBeforeCp: 20,
				evalAfterCp: 25,
				bestMoveSan: "d4",
				explanation: `Coach note on ${san}.`,
			}),
		);
		mocks.listBots.mockResolvedValue([BOT]);
		mocks.startProfileBuild.mockReset();
		mocks.getProfileBuild.mockReset();
		mocks.renameProfileBot.mockReset();
		mocks.deleteProfileBot.mockReset();
		mocks.requestOverSocket.mockReset();
		mocks.handlers.clear();
		// The socket is connected: subscribing to the job is acknowledged.
		mocks.requestOverSocket.mockImplementation(
			async (_event: string, payload: { jobId: string }) => ({
				subscribed: payload.jobId,
			}),
		);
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

	it("labels profile replies by origin and rebuilds the selected bot in place", async () => {
		mocks.listBots.mockResolvedValue([BOT, PROFILE_BOT]);
		mocks.requestBotMove
			.mockResolvedValueOnce({ ...reply("e5"), botId: PROFILE_BOT.id, source: "tree" })
			.mockResolvedValueOnce({ ...reply("Nf6"), botId: PROFILE_BOT.id, source: "engine" });
		mocks.startProfileBuild.mockResolvedValue(
			job({ message: "Rebuilding from Rival's games" }),
		);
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
			expect(mocks.startProfileBuild).toHaveBeenCalledWith("rival"),
		);
		await screen.findByText("Rebuilding from Rival's games");

		act(() =>
			mocks.emit(
				"bot:complete",
				job({
					stage: "done",
					done: true,
					message: "Ready",
					bot: PROFILE_BOT,
				}),
			),
		);
		await screen.findByText(/Bot Rival \(1720 Elo\) is ready\./);
		// A rebuild refreshes the profile, it does not restart the game.
		expect(screen.getByText("e5")).toBeInTheDocument();
	});

	it("builds one profile per submit and follows the job over the socket", async () => {
		mocks.listBots.mockResolvedValue([BOT, PROFILE_BOT]);
		let resolveStart: (value: BotBuildJob) => void = () => {};
		mocks.startProfileBuild.mockImplementation(
			() =>
				new Promise((resolve) => {
					resolveStart = resolve;
				}),
		);
		const user = userEvent.setup();

		renderBotGame();
		const input = await screen.findByLabelText("Username for a profile bot");
		await user.type(input, "rival");
		const build = screen.getByRole("button", { name: "Build" });
		await user.click(build);

		expect(build).toBeDisabled();
		expect(mocks.startProfileBuild).toHaveBeenCalledTimes(1);
		expect(mocks.startProfileBuild).toHaveBeenCalledWith("rival");

		resolveStart(job());
		await screen.findByText("Searching the archive for rival");
		await waitFor(() =>
			expect(mocks.requestOverSocket).toHaveBeenCalledWith(
				"bot:subscribe",
				{ jobId: "job-1" },
				3_000,
			),
		);

		act(() =>
			mocks.emit(
				"bot:progress",
				job({
					stage: "analysing",
					message: "Analysing 3 of 5 games",
					analysed: { done: 3, total: 5 },
				}),
			),
		);
		await screen.findByText("Analysing 3 of 5 games");

		act(() =>
			mocks.emit(
				"bot:complete",
				job({
					stage: "done",
					done: true,
					message: "Ready",
					imported: 5,
					platform: "CHESS_COM",
					bot: PROFILE_BOT,
				}),
			),
		);

		await screen.findByText(/Bot Rival \(1720 Elo\) is ready\./);
		expect(screen.getByText(/Imported 5 games from chess.com/)).toBeInTheDocument();
		expect(screen.getByRole("combobox")).toHaveValue(PROFILE_BOT.id);
		// The catalog was read again, and the form is clear for the next name.
		expect(mocks.listBots).toHaveBeenCalledTimes(2);
		expect(input).toHaveValue("");
	});

	it("shows the backend's reason when it refuses a build", async () => {
		mocks.startProfileBuild.mockRejectedValueOnce(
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
		expect(mocks.startProfileBuild).toHaveBeenCalledTimes(1);
	});

	it("retries a build that failed mid-way", async () => {
		mocks.listBots.mockResolvedValue([BOT, PROFILE_BOT]);
		mocks.startProfileBuild.mockResolvedValue(job());
		const user = userEvent.setup();

		renderBotGame();
		const input = await screen.findByLabelText("Username for a profile bot");
		await user.type(input, "rival");
		await user.click(screen.getByRole("button", { name: "Build" }));
		await screen.findByText("Searching the archive for rival");

		act(() =>
			mocks.emit(
				"bot:failed",
				job({
					stage: "failed",
					done: true,
					message: "The analysis was interrupted.",
					error: "The analysis was interrupted.",
				}),
			),
		);
		await screen.findByText(/The analysis was interrupted\./);

		await user.click(screen.getByRole("button", { name: "Retry" }));
		await waitFor(() =>
			expect(mocks.startProfileBuild).toHaveBeenCalledTimes(2),
		);
		expect(mocks.startProfileBuild).toHaveBeenLastCalledWith("rival");
	});

	it("renames a bot this user built by its stable key", async () => {
		const renamed = { ...PROFILE_BOT, label: "Rival (club)" };
		mocks.listBots.mockResolvedValue([BOT, PROFILE_BOT]);
		mocks.renameProfileBot.mockResolvedValue({ bot: renamed });
		const user = userEvent.setup();

		renderBotGame();
		const select = await screen.findByRole("combobox");
		await user.selectOptions(select, PROFILE_BOT.id);

		const input = await screen.findByLabelText("Rename this bot");
		await user.clear(input);
		await user.type(input, "Rival (club)");
		await user.click(screen.getByRole("button", { name: "Rename" }));

		await waitFor(() =>
			expect(mocks.renameProfileBot).toHaveBeenCalledWith(
				"rival",
				"Rival (club)",
			),
		);
		await screen.findByText("Renamed to Rival (club).");
		expect(
			screen.getByRole("option", { name: /Rival \(club\)/ }),
		).toBeInTheDocument();
	});

	it("deletes a bot this user built after a confirmation", async () => {
		mocks.listBots.mockResolvedValueOnce([BOT, PROFILE_BOT]);
		mocks.listBots.mockResolvedValue([BOT]);
		mocks.deleteProfileBot.mockResolvedValue({ deleted: true });
		const user = userEvent.setup();

		renderBotGame();
		const select = await screen.findByRole("combobox");
		await user.selectOptions(select, PROFILE_BOT.id);

		await user.click(await screen.findByRole("button", { name: "Delete" }));
		expect(
			screen.getByText(/Delete Rival\? The games imported for it stay/),
		).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Delete bot" }));

		await waitFor(() =>
			expect(mocks.deleteProfileBot).toHaveBeenCalledWith("rival"),
		);
		await screen.findByText(/Rival was deleted\./);
		expect(screen.getByRole("combobox")).toHaveValue(BOT.id);
	});

	it("marks a shared bot and offers no editing controls for it", async () => {
		mocks.listBots.mockResolvedValue([BOT, SHARED_BOT]);
		const user = userEvent.setup();

		renderBotGame();
		const select = await screen.findByRole("combobox");
		await user.selectOptions(select, SHARED_BOT.id);

		expect(
			await screen.findByText(/every user can play it, and only/),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Rename" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Delete" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Rebuild" }),
		).not.toBeInTheDocument();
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

	it("coach mode remarks on the player move and the bot reply after each lands", async () => {
		const user = userEvent.setup();
		mocks.requestBotMove.mockResolvedValue({
			botId: BOT.id,
			uci: "e7e5",
			san: "e5",
			fen: fenAfterE5,
			rating: BOT.rating,
			depth: 6,
		});

		renderCoachGame();
		await screen.findByRole("combobox");

		await playE4(user);

		// The bot reply is not held up by the coach, and both moves get a note.
		await waitFor(() =>
			expect(screen.getByText("Coach note on e5.")).toBeInTheDocument(),
		);
		expect(screen.getByText("Coach note on e4.")).toBeInTheDocument();
		expect(mocks.commentOnMove).toHaveBeenCalledWith(
			new Chess().fen(),
			"e4",
		);
		expect(mocks.commentOnMove).toHaveBeenCalledWith(fenAfterE4, "e5");
		expect(mocks.requestBotMove).toHaveBeenCalledTimes(1);

		// A new game clears the feed with the board.
		await user.click(screen.getByRole("button", { name: "New game" }));
		await waitFor(() =>
			expect(screen.queryByText("Coach note on e4.")).toBeNull(),
		);
	});

	it("coach failure shows a retry and never stops the bot reply", async () => {
		const user = userEvent.setup();
		mocks.requestBotMove.mockResolvedValue({
			botId: BOT.id,
			uci: "e7e5",
			san: "e5",
			fen: fenAfterE5,
			rating: BOT.rating,
			depth: 6,
		});
		// Every comment fails until the retry: the first loop is cancelled by
		// the bot reply landing, so the error surfaces from the second loop.
		mocks.commentOnMove.mockRejectedValue(new Error("coach down"));

		renderCoachGame();
		await screen.findByRole("combobox");

		await playE4(user);

		// The bot still replies while the coach is unavailable.
		await waitFor(() => expect(screen.getByText("e5")).toBeInTheDocument());
		expect(mocks.requestBotMove).toHaveBeenCalledTimes(1);
		await screen.findByText(/coach could not judge/i);

		mocks.commentOnMove.mockImplementation(
			async (_fen: string, san: string) => ({
				san,
				uci: "",
				classification: "BEST",
				centipawnLoss: 0,
				evalBeforeCp: 20,
				evalAfterCp: 25,
				explanation: `Coach note on ${san}.`,
			}),
		);
		await user.click(screen.getByRole("button", { name: "Retry" }));

		await waitFor(() =>
			expect(screen.getByText("Coach note on e4.")).toBeInTheDocument(),
		);
	});

	it("coach mode suggests a move without playing it", async () => {
		const user = userEvent.setup();
		mocks.suggestMove.mockResolvedValue({
			bestMoveSan: "d4",
			bestMoveUci: "d2d4",
			evalCp: 35,
		});

		renderCoachGame();
		await screen.findByRole("combobox");

		await user.click(
			screen.getByRole("button", { name: "Suggest a move" }),
		);

		await screen.findByText(/The engine suggests d4/);
		expect(mocks.suggestMove).toHaveBeenCalledTimes(1);
		// Nothing was played for the user: no coach comment, no bot move.
		expect(mocks.commentOnMove).not.toHaveBeenCalled();
		expect(mocks.requestBotMove).not.toHaveBeenCalled();
		expect(screen.getByText(/No moves yet/)).toBeInTheDocument();
	});

	it("names the fifty-move rule", () => {
		expect(gameEndReason(new Chess("8/8/8/4k3/8/8/8/R3K3 w - - 100 80"))).toBe(
			"fifty-move rule",
		);
	});
});
