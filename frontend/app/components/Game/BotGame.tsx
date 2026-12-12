"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess, type Color } from "chess.js";
import { Chessboard } from "../Chessboard/Chessboard";
import { PositionInfo } from "../Chessboard/PositionInfo";
import { MoveHistory } from "../Chessboard/MoveHistory";
import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import { mdiRefresh, mdiTrashCanOutline, mdiUndo } from "@mdi/js";
import {
	Badge,
	Button,
	Figure,
	Message,
	Panel,
	PanelBody,
	PanelHeader,
	Spinner,
} from "@/app/components/ui";
import { useChessGame } from "@/app/core/ChessGameContext";
import { api } from "@/app/lib/api";
import { getCurrentUserId } from "@/app/lib/auth";
import {
	BotApiError,
	deleteProfileBot,
	listBots,
	renameProfileBot,
	requestBotMove,
	type BotBuildJob,
	type BotBuildStage,
	type PublicBot,
} from "@/app/lib/botsApi";
import { useProfileBuild } from "@/app/hooks/useProfileBuild";
import { createBotTurnGuard } from "@/app/lib/botTurn";
import {
	CoachApiError,
	commentOnMove,
	suggestMove,
} from "@/app/lib/coachApi";
import { playMoveSound } from "@/app/lib/moveSound";
import {
	SEVERITY_LABEL,
	SEVERITY_TEXT_CLASS,
	type Severity,
} from "@/app/lib/severity";
import { useAccountStore, useLinkedAccounts } from "@/app/store/accountStore";

type ColourChoice = "w" | "b" | "random";

const STAGE_LABELS: Record<BotBuildStage, string> = {
	searching: "Searching the archive",
	importing: "Importing games",
	analysing: "Analysing games",
	done: "Ready",
	failed: "Build failed",
};

/** The stable key behind a `profile:` bot id; a rename keeps it. */
function profileKey(bot: PublicBot): string {
	return bot.id.startsWith("profile:")
		? bot.id.slice("profile:".length)
		: bot.label;
}

const COLOUR_OPTIONS: { id: ColourChoice; label: string }[] = [
	{ id: "w", label: "White" },
	{ id: "b", label: "Black" },
	{ id: "random", label: "Random" },
];

/** One line in the coach feed: a judged move, or a suggestion. */
interface CoachLine {
	key: number;
	label: string;
	who: string;
	san: string;
	classification?: string;
	centipawnLoss?: number;
	explanation: string;
	/** History length after the judged move; absent for suggestions. */
	ply?: number;
}

/** FEN before ply `index` (0-based), replayed through chess.js for reading. */
function fenBeforePly(sans: string[], index: number): string {
	const chess = new Chess();
	for (let i = 0; i < index; i++) chess.move(sans[i]);
	return chess.fen();
}

/** "12." for White's move, "12…" for Black's, matching the scoresheet. */
function moveLabelFor(index: number): string {
	return `${Math.floor(index / 2) + 1}${index % 2 === 0 ? "." : "…"}`;
}

/** A signed centipawn count for prose, for example "+35 centipawns". */
function formatCpSigned(cp: number): string {
	const sign = cp > 0 ? "+" : cp < 0 ? "−" : "";
	return `${sign}${Math.abs(Math.round(cp))} centipawns`;
}

/** One segment of the "playing as" control. */
function ColourButton({
	option,
	active,
	onClick,
}: {
	option: { id: ColourChoice; label: string };
	active: boolean;
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			aria-pressed={active}
			onClick={onClick}
			className={`h-7 flex-1 px-2.5 text-xs font-medium transition-colors ${
				active ? "bg-accent text-accent-ink" : "bg-raised text-muted hover:text-ink"
			}`}
		>
			{option.label}
		</button>
	);
}

/**
 * `/play?mode=bot` (and `/play?mode=coach`): one game against the backend bot.
 *
 * The client owns the game (chess.js in `ChessGameContext`); the backend only
 * answers "given this FEN, what do you play". Every reply is applied as SAN
 * through the context, so legality still comes from chess.js and the board can
 * never show a position chess.js did not produce.
 *
 * Coach mode (`withCoach`) adds a commentary feed beside the board. Each
 * move is judged only after chess.js has applied it, by `POST
 * /api/coach/comment`; the bot move never waits on the coach, so a coach
 * failure is one inline retry line, never a frozen game.
 */
export function BotGame({ withCoach = false }: { withCoach?: boolean } = {}) {
	const {
		fen,
		history,
		orientation,
		lastMove,
		gameOver,
		makeMoveSan,
		undo,
		reset,
		setOrientation,
		getPgn,
		getEndReason,
	} = useChessGame();
	const accounts = useLinkedAccounts();
	const markSynced = useAccountStore((s) => s.markSynced);

	const [bots, setBots] = useState<PublicBot[] | null>(null);
	const [catalogError, setCatalogError] = useState<string | null>(null);
	const [botId, setBotId] = useState("");
	const [colourChoice, setColourChoice] = useState<ColourChoice>("w");
	const [playerColor, setPlayerColor] = useState<Color>("w");
	const [thinking, setThinking] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [retryNonce, setRetryNonce] = useState(0);
	const [resigned, setResigned] = useState(false);
	const [saving, setSaving] = useState(false);
	const [saveError, setSaveError] = useState<string | null>(null);
	const [savedGameId, setSavedGameId] = useState<string | null>(null);
	const [profileName, setProfileName] = useState("");
	const [buildNote, setBuildNote] = useState<string | null>(null);
	const [manageError, setManageError] = useState<string | null>(null);
	const [renameValue, setRenameValue] = useState("");
	const [renaming, setRenaming] = useState(false);
	const [confirmDelete, setConfirmDelete] = useState(false);
	const [deleting, setDeleting] = useState(false);
	// The id of the bot currently on the board, read by `finishBuild` so a
	// rebuild of that same bot does not reset the game.
	const selectedBot = useRef(botId);
	// Bot replies this game, so the panel can say whether a move came from the
	// profile's opening tree or from the engine.
	const [botReplies, setBotReplies] = useState<
		{ san: string; source: "tree" | "engine" }[]
	>([]);
	// Coach mode state. `coachCommentedPly` counts the plies already judged;
	// `coachGen` drops any reply that lands after a new game or take-back.
	const [coachOn, setCoachOn] = useState(withCoach);
	const [coachLines, setCoachLines] = useState<CoachLine[]>([]);
	const [coachError, setCoachError] = useState<string | null>(null);
	const [coachBusy, setCoachBusy] = useState(false);
	const [suggesting, setSuggesting] = useState(false);
	const [coachRetryNonce, setCoachRetryNonce] = useState(0);
	const coachGen = useRef(0);
	const coachCommentedPly = useRef(0);
	const coachLineKey = useRef(0);

	// Lives outside render: the token outlives a re-render, and a new game
	// invalidates whatever the engine was working on.
	const guard = useRef(createBotTurnGuard());
	const initialStartSoundPlayed = useRef(false);

	const bot = useMemo(
		() => bots?.find((b) => b.id === botId) ?? null,
		[bots, botId],
	);
	const botColor: Color = playerColor === "w" ? "b" : "w";
	const boardPlayers = useMemo(
		() => ({
			white:
				playerColor === "w"
					? { name: "You", label: "White" }
					: {
							name: bot?.label ?? "Bot",
							rating: bot?.rating,
							label: "White",
						},
			black:
				playerColor === "b"
					? { name: "You", label: "Black" }
					: {
							name: bot?.label ?? "Bot",
							rating: bot?.rating,
							label: "Black",
						},
		}),
		[bot?.label, bot?.rating, playerColor],
	);

	/**
	 * Side to move from the FEN. Game-over state comes from the context, not a
	 * FEN parse: a repetition is only visible with the move history.
	 */
	const turnToMove = useMemo(() => new Chess(fen).turn(), [fen]);

	const loadCatalog = useCallback(async () => {
		setCatalogError(null);
		try {
			const list = await listBots();
			setBots(list);
			setBotId((current) =>
				current && list.some((b) => b.id === current)
					? current
					: (list[0]?.id ?? ""),
			);
		} catch (err) {
			setBots([]);
			setCatalogError(
				err instanceof BotApiError
					? err.message
					: "Could not load the bot list.",
			);
		}
	}, []);

	useEffect(() => {
		void loadCatalog();
	}, [loadCatalog]);

	useEffect(() => {
		if (!bot || initialStartSoundPlayed.current) return;
		initialStartSoundPlayed.current = true;
		playMoveSound("game_start");
	}, [bot]);

	/** Fresh board, same opponent and colour; outstanding replies go stale. */
	const restart = useCallback(() => {
		guard.current.reset();
		initialStartSoundPlayed.current = true;
		playMoveSound("game_start");
		setResigned(false);
		setThinking(false);
		setError(null);
		setSaveError(null);
		setSavedGameId(null);
		setBotReplies([]);
		coachGen.current += 1;
		coachCommentedPly.current = 0;
		setCoachLines([]);
		setCoachError(null);
		setCoachBusy(false);
		reset();
	}, [reset]);

	/** New game with a (possibly randomised) player colour. */
	const startGame = useCallback(
		(choice: ColourChoice) => {
			const colour: Color =
				choice === "random" ? (Math.random() < 0.5 ? "w" : "b") : choice;
			setColourChoice(choice);
			setPlayerColor(colour);
			// Orientation follows the player and never flips back to the bot.
			setOrientation(colour);
			restart();
		},
		[restart, setOrientation],
	);

	const chooseBot = (nextId: string) => {
		setBotId(nextId);
		restart();
	};

	/**
	 * A finished build refreshes the catalog and preselects the new bot.
	 * Importing and analysing games happens in the background, so the panel
	 * shows the stages instead of one long request.
	 */
	const finishBuild = useCallback(
		async (finished: BotBuildJob) => {
			const list = await listBots().catch(() => null);
			if (list) setBots(list);
			const built = finished.bot;
			if (built) {
				setBotId(built.id);
				if (built.id !== selectedBot.current) restart();
			}
			setBuildNote(
				`${built?.shared ? "Shared bot" : "Bot"} ${built?.label ?? finished.username} (${built?.rating ?? "?"} Elo) is ready.` +
					(finished.imported > 0
						? ` Imported ${finished.imported} games from ${finished.platform === "LICHESS" ? "Lichess" : "chess.com"}.`
						: "") +
					(finished.queued > 0
						? ` ${finished.queued} games are being analysed; rebuild later for a fuller error model.`
						: ""),
			);
		},
		[restart],
	);

	const build = useProfileBuild(finishBuild);

	/** Keep the rename field in step with the bot the player selected. */
	useEffect(() => {
		selectedBot.current = botId;
	}, [botId]);

	/** Keep the rename field in step with the bot the player selected. */
	useEffect(() => {
		setRenameValue(bot?.label ?? "");
		setConfirmDelete(false);
		setManageError(null);
	}, [bot?.id, bot?.label]);

	/** Start a build and follow its stages; a double click is one job. */
	const startBuild = async (event: React.FormEvent) => {
		event.preventDefault();
		const name = profileName.trim();
		if (!name || build.starting) return;
		setBuildNote(null);
		if (await build.start(name)) setProfileName("");
	};

	/** Rebuild a bot this user built, without leaving the game. */
	const rebuildProfile = () => {
		if (!bot || !bot.editable || build.starting) return;
		setBuildNote(null);
		void build.start(profileKey(bot));
	};

	const renameSelected = async (event: React.FormEvent) => {
		event.preventDefault();
		if (!bot || !bot.editable || renaming) return;
		const label = renameValue.trim();
		if (!label) {
			setManageError("Enter a name for this bot.");
			return;
		}
		setRenaming(true);
		setManageError(null);
		try {
			const { bot: updated } = await renameProfileBot(
				profileKey(bot),
				label,
			);
			setBots(
				(prev) =>
					prev?.map((b) => (b.id === updated.id ? updated : b)) ?? null,
			);
			setBuildNote(`Renamed to ${updated.label}.`);
		} catch (err) {
			setManageError(
				err instanceof BotApiError
					? err.message
					: "Could not rename this bot.",
			);
		} finally {
			setRenaming(false);
		}
	};

	const deleteSelected = async () => {
		if (!bot || !bot.editable || deleting) return;
		const label = bot.label;
		setDeleting(true);
		setManageError(null);
		try {
			await deleteProfileBot(profileKey(bot));
			const list = await listBots().catch(() => null);
			if (list) {
				setBots(list);
				chooseBot(list[0]?.id ?? "");
			}
			setConfirmDelete(false);
			setBuildNote(`${label} was deleted.`);
		} catch (err) {
			setManageError(
				err instanceof BotApiError
					? err.message
					: "Could not delete this bot.",
			);
		} finally {
			setDeleting(false);
		}
	};

	/**
	 * The turn engine. Fires whenever the board is on the bot's side to move;
	 * `guard.claim` makes a position requestable exactly once, and the
	 * generation token drops a reply that lands after a new game, take-back
	 * or resign.
	 */
	useEffect(() => {
		if (!bot || resigned || gameOver || turnToMove !== botColor) return;
		const token = guard.current.claim(fen);
		if (token === null) return;

		let cancelled = false;
		const play = async () => {
			setThinking(true);
			setError(null);
			try {
				const reply = await requestBotMove(fen, bot.id);
				if (cancelled || !guard.current.isCurrent(token)) return;
				// The bot's SAN goes through chess.js; an illegal reply is
				// ignored rather than thrown into the board.
				const applied = makeMoveSan(reply.san);
				if (!applied) {
					guard.current.forget(fen);
											setError(
							"The bot returned a move that is not legal here. Retry, or start a new game.",
						);
					} else {
						setBotReplies((prev) => [
							...prev,
							{ san: reply.san, source: reply.source ?? "engine" },
						]);
					}
			} catch (err) {
				if (cancelled || !guard.current.isCurrent(token)) return;
				guard.current.forget(fen);
				setError(
					err instanceof BotApiError
						? err.message
						: "The bot did not answer. Retry the move.",
				);
			} finally {
				if (!cancelled && guard.current.isCurrent(token)) {
					setThinking(false);
				}
			}
		};
		void play();

		return () => {
			cancelled = true;
		};
	}, [
		bot,
		botColor,
		fen,
		gameOver,
		makeMoveSan,
		turnToMove,
		resigned,
		retryNonce,
	]);

	const retryBotMove = () => {
		guard.current.forget(fen);
		setError(null);
		setRetryNonce((n) => n + 1);
	};

	/**
	 * The coach loop. Runs only in coach mode with coaching on, and only over
	 * plies chess.js has already applied: each entry is judged from the FEN
	 * before it, in order, one request at a time. A failure stops the loop
	 * without advancing the judged count, so Retry judges that same move; the
	 * game itself never waits on any of this.
	 */
	useEffect(() => {
		if (!withCoach || !coachOn) return;
		if (coachCommentedPly.current >= history.length) return;
		const gen = coachGen.current;
		let cancelled = false;

		const run = async () => {
			setCoachBusy(true);
			const sans = history.map((m) => m.san);
			while (
				!cancelled &&
				coachGen.current === gen &&
				coachCommentedPly.current < sans.length
			) {
				const index = coachCommentedPly.current;
				const entry = history[index];
				try {
					const comment = await commentOnMove(
						fenBeforePly(sans, index),
						entry.san,
					);
					if (cancelled || coachGen.current !== gen) return;
					coachCommentedPly.current = index + 1;
					coachLineKey.current += 1;
					const key = coachLineKey.current;
					setCoachLines((prev) =>
						[
							...prev,
							{
								key,
								ply: index + 1,
								label: moveLabelFor(index),
								who:
									entry.color === playerColor
										? "You"
										: (bot?.label ?? "Bot"),
								san: comment.san,
								classification: comment.classification,
								centipawnLoss: comment.centipawnLoss,
								explanation: comment.explanation,
							},
						].slice(-12),
					);
					setCoachError(null);
				} catch (err) {
					if (cancelled || coachGen.current !== gen) return;
					setCoachError(
						err instanceof CoachApiError
							? err.message
							: "The coach could not judge that move. Retry, or keep playing: the game continues without it.",
					);
					break;
				}
			}
			if (!cancelled && coachGen.current === gen) setCoachBusy(false);
		};
		void run();

		return () => {
			cancelled = true;
		};
	}, [
		withCoach,
		coachOn,
		history,
		coachRetryNonce,
		playerColor,
		bot?.label,
	]);

	/** Ask the coach for a move on the player's turn. Shown, never played. */
	const askCoach = async () => {
		if (
			suggesting ||
			!bot ||
			resigned ||
			gameOver ||
			turnToMove !== playerColor
		) {
			return;
		}
		const gen = coachGen.current;
		setSuggesting(true);
		setCoachError(null);
		try {
			const suggestion = await suggestMove(fen);
			if (coachGen.current !== gen) return;
			coachLineKey.current += 1;
			const key = coachLineKey.current;
			const evalText =
				suggestion.mate !== undefined
					? `mate in ${Math.abs(suggestion.mate)} for you`
					: `${formatCpSigned(suggestion.evalCp)} for you`;
			setCoachLines((prev) =>
				[
					...prev,
					{
						key,
						label: "Coach",
						who: "Coach",
						san: suggestion.bestMoveSan,
						explanation: `The engine suggests ${suggestion.bestMoveSan}, with the position at ${evalText}. It is a suggestion only: nothing was played for you.`,
					},
				].slice(-12),
			);
		} catch (err) {
			if (coachGen.current !== gen) return;
			setCoachError(
				err instanceof CoachApiError
					? err.message
					: "The coach could not suggest a move. Retry, or play on without it.",
			);
		} finally {
			setSuggesting(false);
		}
	};

	const resign = () => {
		guard.current.reset();
		playMoveSound("resign");
		setResigned(true);
		setThinking(false);
		setError(null);
	};

	const playerHasMoved = history.some((m) => m.color === playerColor);

	const canPlay =
		Boolean(bot) && !thinking && !resigned && !gameOver;

	/**
	 * Take back removes the bot's reply *and* the player's move (the context's
	 * `undo` pops two plies). Only offered once the player has moved and it is
	 * their turn again.
	 */
	const canTakeBack =
		canPlay && turnToMove === playerColor && playerHasMoved;

	const takeBack = () => {
		if (!canTakeBack) return;
		guard.current.reset();
		setThinking(false);
		setError(null);
		setSaveError(null);
		setSavedGameId(null);
		// The coach feed follows the board: lines for the two plies being
		// taken back (and any suggestion made in that position) go with them.
		coachGen.current += 1;
		coachCommentedPly.current = Math.max(0, history.length - 2);
		setCoachLines((prev) =>
			prev.filter((line) => line.ply !== undefined && line.ply <= history.length - 2),
		);
		setCoachError(null);
		setCoachBusy(false);
		// `undo` pops the player's move and the bot's reply together.
		setBotReplies((prev) => prev.slice(0, -1));
		undo();
	};

	const finished = gameOver || resigned;
	const canSave = finished && history.length > 0 && !saving;

	useEffect(() => {
		if (!gameOver || resigned || history.length === 0) return;
		if (getEndReason() !== "checkmate") playMoveSound("game_end");
	}, [gameOver, getEndReason, history.length, resigned]);

	const saveAndAnalyse = async () => {
		if (!canSave) return;
		setSaveError(null);

		const userId = getCurrentUserId();
		if (!userId) {
			setSaveError("Sign in from the top bar to save and analyse this game.");
			return;
		}
		const account = accounts[0];
		if (!account) {
			setSaveError(
				"Link a chess.com or Lichess account in Settings first: saved games are stored against one of your accounts.",
			);
			return;
		}

		// The context's chess.js instance owns history, so this distinguishes
		// checkmate from every draw: a bare FEN cannot see a repetition.
		const endReason = resigned ? "resignation" : getEndReason();
		if (!endReason) {
			setSaveError("The game is not finished yet.");
			return;
		}

		const opponent = bot?.label ?? "Bot";
		setSaving(true);
		try {
			// The local account cache can predate this browser (or a fresh
			// sign-in). `link` is idempotent and returns the stored row id.
			let accountId = account.accountId;
			if (!accountId) {
				const linked = await api.linkAccount(
					userId,
					account.platform,
					account.username,
				);
				accountId = linked.id;
				markSynced(account.platform, account.username, linked.id);
			}

			const game = await api.createGame({
				accountId,
				platform: account.platform,
				externalId: `local-${Date.now().toString(36)}-${Math.random()
					.toString(36)
					.slice(2, 8)}`,
				pgn: getPgn(),
				// The backend's GameSource has no LOCAL; a game played in the
				// app is MANUAL (backend M7 struck the LOCAL item).
				source: "MANUAL",
				whiteUsername: playerColor === "w" ? "You" : opponent,
				blackUsername: playerColor === "w" ? opponent : "You",
				playedAt: new Date().toISOString(),
				endReason,
			});
			setSavedGameId(game.id);
		} catch (err) {
			setSaveError((err as Error).message);
		} finally {
			setSaving(false);
		}
	};

	const isProfileBot = botId.startsWith("profile:");
	const buildJob = build.job;
	const lastBotReply = botReplies[botReplies.length - 1] ?? null;
	const treeReplies = botReplies.filter((r) => r.source === "tree").length;

	const status = resigned
		? "You resigned."
		: gameOver
			? "Game over."
			: thinking
				? "Bot is thinking…"
				: turnToMove === playerColor
					? "Your move."
					: "Bot to move.";

	return (
		<div className="grid w-full grid-cols-1 gap-6 xl:grid-cols-[minmax(0,720px)_minmax(0,1fr)] xl:items-start">
			<div className="flex w-full min-w-0 flex-col gap-3 lg:sticky lg:top-20">
				<Chessboard
					orientation={orientation}
					showCoordinates
					mounted
					playerDetails={boardPlayers}
					disabled={!canPlay}
					playableColor={playerColor}
					lastMove={lastMove ? [lastMove.from, lastMove.to] : []}
				/>

				<div className="flex flex-wrap items-center gap-2">
					<Button
						onClick={takeBack}
						size="sm"
						variant="secondary"
						disabled={!canTakeBack}
					>
						<Icon path={mdiUndo} size="0.875rem" className="shrink-0" />
						Take back
					</Button>
					<Button
						onClick={resign}
						size="sm"
						variant="danger"
						disabled={!bot || resigned || gameOver}
					>
						Resign
					</Button>
					<Button
						onClick={() => startGame(colourChoice)}
						size="sm"
						variant="secondary"
					>
						<Icon path={mdiRefresh} size="0.875rem" className="shrink-0" />
						New game
					</Button>
					<span className="ml-auto flex items-center gap-1.5 text-xs text-dim">
						{thinking && <Spinner size="sm" label="Bot thinking" />}
						{isProfileBot && lastBotReply && (
							<Badge
								tone={lastBotReply.source === "tree" ? "accent" : "neutral"}
								title={
									lastBotReply.source === "tree"
										? `From ${bot?.label ?? "the player"}'s games`
										: "Chosen by the engine"
								}
							>
								{lastBotReply.source === "tree" ? "From openings" : "Engine pick"}
							</Badge>
						)}
						{status}
					</span>
				</div>

				<div className="flex flex-col gap-2">
					<Button
						onClick={() => void saveAndAnalyse()}
						size="sm"
						variant="primary"
						disabled={!canSave}
					>
						{saving ? "Saving…" : "Save & analyse"}
					</Button>
					{!finished && history.length > 0 && (
						<p className="text-xs text-dim">
							Save & analyse becomes available when the game ends.
						</p>
					)}
					{savedGameId && (
						<Message kind="ok">
							Saved.{" "}
							<Link
								href={`/analyze?gameId=${encodeURIComponent(savedGameId)}`}
								className="font-medium underline"
							>
								Open it in the analysis workspace
							</Link>
							.
						</Message>
					)}
					{saveError && <Message kind="err">{saveError}</Message>}
				</div>
			</div>

			<div className="flex min-w-0 flex-col gap-4">
				{withCoach && (
					<Panel>
						<PanelHeader
							action={
								<Button
									size="sm"
									variant="secondary"
									aria-pressed={coachOn}
									onClick={() => {
										setCoachOn((v) => !v);
										setCoachBusy(false);
									}}
								>
									{coachOn ? "On" : "Off"}
								</Button>
							}
						>
							Coach
						</PanelHeader>
						<PanelBody className="flex flex-col gap-3">
							<p className="text-xs leading-relaxed text-dim">
								The coach remarks on each move after it is played, with
								its centipawn cost. The bot still plays the other side,
								and the coach never moves for you.
							</p>
							{coachLines.length === 0 ? (
								<p className="text-xs text-dim">
									{coachBusy
										? "Coach is judging the last move…"
										: coachOn
											? "No moves to judge yet. Play a move and the coach will remark on it."
											: "Coaching is off. Turn it on to hear remarks on each move."}
								</p>
							) : (
								<ol aria-live="polite" className="flex flex-col gap-3">
									{coachLines.map((line) => (
										<li
											key={line.key}
											className="border-t border-seam pt-2 first:border-t-0 first:pt-0"
										>
											<p className="flex flex-wrap items-baseline gap-x-2 text-xs">
												<span className="font-mono text-dim">{line.label}</span>
												<span className="font-mono font-semibold text-ink">
													{line.who} {line.san}
												</span>
												{line.classification &&
													line.classification in SEVERITY_LABEL && (
														<span
															className={`font-mono font-semibold ${SEVERITY_TEXT_CLASS[line.classification as Severity]}`}
														>
															{
																SEVERITY_LABEL[
																	line.classification as Severity
																]
															}
														</span>
													)}
												{line.centipawnLoss !== undefined && (
													<span className="font-mono text-dim">
														−{line.centipawnLoss} centipawns
													</span>
												)}
											</p>
											<p className="mt-0.5 text-xs leading-relaxed text-muted">
												{line.explanation}
											</p>
										</li>
									))}
								</ol>
							)}
							{coachBusy && coachLines.length > 0 && (
								<p className="flex items-center gap-2 text-xs text-dim">
									<Spinner size="sm" label="Coach judging" />
									Coach is judging the last move…
								</p>
							)}
							{coachError && (
								<div className="flex flex-wrap items-center gap-2">
									<Message kind="err">{coachError}</Message>
									<Button
										size="sm"
										onClick={() => {
											setCoachError(null);
											setCoachRetryNonce((n) => n + 1);
										}}
									>
										Retry
									</Button>
								</div>
							)}
							<div>
								<Button
									size="sm"
									variant="secondary"
									onClick={() => void askCoach()}
									disabled={
										suggesting ||
										!bot ||
										resigned ||
										gameOver ||
										turnToMove !== playerColor
									}
								>
									{suggesting ? "Thinking…" : "Suggest a move"}
								</Button>
								<p className="mt-1.5 text-xs text-dim">
									Available on your turn. The suggestion is shown, never
									played for you.
								</p>
							</div>
						</PanelBody>
					</Panel>
				)}
				<Panel>
					<PanelHeader>Opponent</PanelHeader>
					<PanelBody className="flex flex-col gap-3">
						{bots === null && !catalogError ? (
							<p className="flex items-center gap-2 text-xs text-dim">
								<Spinner size="sm" label="Loading bots" />
								Loading the bot list…
							</p>
						) : catalogError ? (
							<>
								<Message kind="err">{catalogError}</Message>
								<div>
									<Button
										size="sm"
										onClick={() => void loadCatalog()}
									>
										<Icon path={mdiRefresh} size="0.8125rem" className="shrink-0" />
										Retry
									</Button>
								</div>
							</>
						) : null}

						{bots && bots.length > 0 && (
							<>
								<label className="flex flex-col gap-1.5">
									<span className="text-xs font-medium text-muted">
										Bot
									</span>
									<select
										value={botId}
										onChange={(e) =>
											chooseBot(e.target.value)
										}
										className="h-9 w-full rounded-[var(--radius-control)] border border-seam bg-inset px-2 text-sm text-ink transition-colors hover:border-seam-strong focus:border-accent "
									>
										{bots.map((option) => (
											<option
												key={option.id}
												value={option.id}
											>
												{option.label} · {option.rating}
											</option>
										))}
									</select>
								</label>
								{bot && (
									<Figure
										value={bot.rating}
										unit="Elo"
										label={bot.label}
										caption={bot.description}
										size="m"
									/>
								)}

								{isProfileBot && (
									<p className="text-xs text-dim">
										{botReplies.length === 0
											? "No replies yet this game."
											: `${treeReplies} from openings, ${
													botReplies.length - treeReplies
												} from the engine.`}
									</p>
								)}

								{/* Only the player who built a bot can edit it; a shared bot
								    says why it has no controls here. */}
								{bot && (bot.editable || bot.shared) && (
									<div className="flex flex-col gap-2 border-t border-seam pt-3">
										{bot.shared ? (
											<p className="text-xs text-dim">
												This bot is shared: every user can play it, and only
												the player who built it can edit it.
											</p>
										) : (
											<>
												<div className="flex flex-wrap items-center justify-between gap-2">
													<p className="text-xs text-dim">
														You built this bot: rename, rebuild or delete it.
													</p>
													<div className="flex items-center gap-2">
														<Button
															size="sm"
															variant="secondary"
															onClick={rebuildProfile}
															disabled={build.starting}
															title="Recompute this profile from your archive"
														>
															<Icon path={mdiRefresh} size="0.8125rem" className="shrink-0" />
															{build.starting ? "Rebuilding…" : "Rebuild"}
														</Button>
														<Button
															size="sm"
															variant="danger"
															onClick={() => setConfirmDelete(true)}
															disabled={deleting}
														>
															<Icon path={mdiTrashCanOutline} size="0.8125rem" className="shrink-0" />
															Delete
														</Button>
													</div>
												</div>

												<form
													onSubmit={(event) => void renameSelected(event)}
													className="flex gap-2"
												>
													<input
														value={renameValue}
														onChange={(e) => setRenameValue(e.target.value)}
														aria-label="Rename this bot"
														maxLength={40}
														className="h-8 min-w-0 flex-1 rounded-[var(--radius-control)] border border-seam bg-inset px-2 text-xs text-ink transition-colors hover:border-seam-strong focus:border-accent "
													/>
													<Button
														type="submit"
														size="sm"
														disabled={renaming || !renameValue.trim()}
													>
														{renaming ? "Saving…" : "Rename"}
													</Button>
												</form>

												{confirmDelete && (
													<div className="flex flex-wrap items-center gap-2">
														<Message kind="err">
															Delete {bot.label}? The games imported for it stay
															in the bot archive, not in your library.
														</Message>
														<Button
															size="sm"
															variant="danger"
															onClick={() => void deleteSelected()}
															disabled={deleting}
														>
															{deleting ? "Deleting…" : "Delete bot"}
														</Button>
														<Button
															size="sm"
															variant="ghost"
															onClick={() => setConfirmDelete(false)}
															disabled={deleting}
														>
															Cancel
														</Button>
													</div>
												)}
											</>
										)}
										{manageError && <Message kind="err">{manageError}</Message>}
									</div>
								)}

								{/* Build progress is a job, not one long request: the socket
								    relays each stage and the polling fallback covers a
								    missed ack. */}
								<form
									onSubmit={(event) => void startBuild(event)}
									className="flex flex-col gap-2 border-t border-seam pt-3"
								>
									<label className="flex flex-col gap-1.5">
										<span className="text-xs font-medium text-muted">
											Play like a player
										</span>
										<div className="flex gap-2">
											<input
												value={profileName}
												onChange={(e) => setProfileName(e.target.value)}
												placeholder="chess.com or Lichess username"
												maxLength={40}
												aria-label="Username for a profile bot"
												className="h-9 min-w-0 flex-1 rounded-[var(--radius-control)] border border-seam bg-inset px-2 text-sm text-ink transition-colors hover:border-seam-strong focus:border-accent "
											/>
											<Button
												type="submit"
												size="sm"
												disabled={build.starting || !profileName.trim()}
											>
												{build.starting ? "Starting…" : "Build"}
											</Button>
										</div>
									</label>
									<p className="text-xs text-dim">
										Copies opening choices and a measured error rate from
										the player&apos;s public games. The newest five are imported
										when none are in your archive, into a bot archive that stays
										out of your library, progress and repertoire. Not a real
										person&apos;s exact play.
									</p>
									{build.error && <Message kind="err">{build.error}</Message>}
									{buildJob && !buildJob.done && (
										<div
											aria-live="polite"
											className="rounded-[var(--radius-tight)] border border-seam px-2.5 py-2"
										>
											<p className="flex items-center gap-2 text-xs text-muted">
												<Spinner size="sm" label="Building the bot" />
												{buildJob.message}
											</p>
											{buildJob.analysed && buildJob.analysed.total > 0 && (
												<div
													aria-hidden="true"
													className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-raised"
												>
													<div
														className="h-full rounded-full bg-accent"
														style={{
															width: `${Math.round(
																(buildJob.analysed.done /
																	buildJob.analysed.total) *
																	100,
															)}%`,
														}}
													/>
												</div>
											)}
											<p className="mt-1 text-[10px] text-dim">
												{STAGE_LABELS[buildJob.stage]}
												{buildJob.platform
													? ` from ${
															buildJob.platform === "LICHESS"
																? "Lichess"
																: "chess.com"
														}`
													: ""}
											</p>
										</div>
									)}
									{buildJob?.stage === "failed" && (
										<div className="flex flex-wrap items-center gap-2">
											<Message kind="err">
												{buildJob.error ?? "The build failed."}
											</Message>
											<Button
												size="sm"
												variant="secondary"
												onClick={() => void build.start(buildJob.username)}
												disabled={build.starting}
											>
												<Icon path={mdiRefresh} size="0.8125rem" className="shrink-0" />
												Retry
											</Button>
										</div>
									)}
									{buildNote && <Message kind="ok">{buildNote}</Message>}
								</form>

								<div>
									<p className="mb-1.5 text-xs font-medium text-muted">
										Playing as
									</p>
									<div
										role="group"
										aria-label="Playing as"
										className="flex overflow-hidden rounded-[var(--radius-tight)] border border-seam"
									>
										{COLOUR_OPTIONS.map((option, i) => (
											<div
												key={option.id}
												className={`flex flex-1 ${i > 0 ? "border-l border-seam" : ""}`}
											>
												<ColourButton
													option={option}
													active={
														option.id ===
														colourChoice
													}
													onClick={() =>
														startGame(option.id)
													}
												/>
											</div>
										))}
									</div>
									<p className="mt-1.5 text-xs text-dim">
										Changing colour starts a new game. The
										board stays oriented to your side.
									</p>
								</div>
							</>
						)}

						{error && (
							<div className="flex flex-wrap items-center gap-2">
								<Message kind="err">{error}</Message>
								<Button size="sm" onClick={retryBotMove}>
									Retry
								</Button>
							</div>
						)}
					</PanelBody>
				</Panel>

				<PositionInfo />
				<MoveHistory />
			</div>
		</div>
	);
}

export default BotGame;
