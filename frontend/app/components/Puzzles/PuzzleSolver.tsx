"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Chess, type Move, type Square } from "chess.js";
import { Chessboard } from "../Chessboard/Chessboard";
import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import { mdiRefresh } from "@mdi/js";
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
import {
	PuzzleApiError,
	puzzlesApi,
	type Puzzle,
	type PuzzleSession,
	type PuzzleStats,
} from "@/app/lib/puzzlesApi";
import { durationLabel, formatDuration } from "@/app/lib/puzzleTime";
import { playMoveSound } from "@/app/lib/moveSound";
import { puzzleThemeLabel } from "@/app/lib/puzzleTheme";

const THEMES = [
	"all",
	"fork",
	"pin",
	"skewer",
	"mate",
	"mateIn1",
	"mateIn2",
	"sacrifice",
	"hangingPiece",
	"discoveredAttack",
	"backRankMate",
];

const BANDS: { id: string; label: string; min?: number; max?: number }[] = [
	{ id: "all", label: "Any rating" },
	{ id: "easy", label: "≤ 1200", max: 1200 },
	{ id: "club", label: "1200 – 1600", min: 1200, max: 1600 },
	{ id: "hard", label: "1600 +", min: 1600 },
];

/**
 * `/puzzles`: a tactics trainer backed by server-judged attempts.
 *
 * The board is controlled by this component (`position` + `onMoveAttempt`) so a
 * wrong move can be refused without ever advancing the position. Correctness
 * comes only from `POST /api/puzzles/:id/attempt`; chess.js is used here for
 * legal-move hints and the UCI of the clicked move, never to judge.
 */
export function PuzzleSolver({ initialTheme }: { initialTheme?: string }) {
	const [theme, setTheme] = useState(initialTheme || "all");
	// A deep link may name a theme the picker does not list (stats expose every
	// Lichess theme); keep it selectable instead of silently resetting.
	const themeOptions =
		initialTheme && !THEMES.includes(initialTheme)
			? [...THEMES, initialTheme]
			: THEMES;
	const [band, setBand] = useState("all");
	const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
	const [fen, setFen] = useState("");
	const [lastMove, setLastMove] = useState<string[]>([]);
	const [loading, setLoading] = useState(true);
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [message, setMessage] = useState<string | null>(null);
	const [wrongSquare, setWrongSquare] = useState<string | null>(null);
	const [solved, setSolved] = useState<{
		solution: { san: string; uci: string }[];
		retries: number;
		durationMs?: number;
		hints: number;
	} | null>(null);
	const [stats, setStats] = useState<PuzzleStats | null>(null);
	/** Server-owned solve metrics for the puzzle on screen. */
	const [session, setSession] = useState<PuzzleSession | null>(null);
	/** Display timer, seeded from the server's elapsed value. */
	const [elapsedMs, setElapsedMs] = useState(0);
	const [hint, setHint] = useState<{
		level: number;
		text: string;
		square: string | null;
	} | null>(null);
	const [hintLoading, setHintLoading] = useState(false);
	const [hintError, setHintError] = useState<string | null>(null);
	/** Calibration: the stated confidence, before the first move. */
	const [confidence, setConfidence] = useState<number | null>(null);
	const [confidenceSaved, setConfidenceSaved] = useState(false);
	const [confidenceError, setConfidenceError] = useState<string | null>(null);
	const [reload, setReload] = useState(0);
	const wrongTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	/** Bumped whenever a different puzzle loads; stale replies are dropped. */
	const puzzleToken = useRef(0);

	const range = BANDS.find((b) => b.id === band) ?? BANDS[0]!;

	/** Load the next puzzle whenever the filters change or "Next" is pressed. */
	useEffect(() => {
		let cancelled = false;
		const token = ++puzzleToken.current;
		setLoading(true);
		setError(null);
		setMessage(null);
		setPuzzle(null);
		setSolved(null);
		setWrongSquare(null);
		setHint(null);
		setHintError(null);
		setSession(null);
		setElapsedMs(0);
		setConfidence(null);
		setConfidenceSaved(false);
		setConfidenceError(null);

		puzzlesApi
			.next({
				...(theme === "all" ? {} : { theme }),
				...(range.min !== undefined ? { minRating: range.min } : {}),
				...(range.max !== undefined ? { maxRating: range.max } : {}),
			})
			.then((next) => {
				if (cancelled || token !== puzzleToken.current) return;
				setPuzzle(next);
				setFen(next.fen);
				setLastMove([]);
				setSession(next.session);
				setElapsedMs(next.session.elapsedMs);
				playMoveSound("puzzle_start");
			})
			.catch((err) => {
				if (cancelled || token !== puzzleToken.current) return;
				setError(
					err instanceof PuzzleApiError
						? err.message
						: "Could not load a puzzle. Is the backend running?",
				);
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});

		return () => {
			cancelled = true;
		};
	}, [theme, band, reload, range.min, range.max]);

	const refreshStats = useCallback(() => {
		puzzlesApi
			.stats()
			.then(setStats)
			.catch(() => {
				/* signed out or offline: the header simply has no numbers */
			});
	}, []);

	useEffect(() => {
		refreshStats();
	}, [refreshStats, reload]);

	/**
	 * Display timer only: it starts once a puzzle and its session have loaded,
	 * stops on a terminal state, and the server's value replaces it after every
	 * attempt or hint.
	 */
	useEffect(() => {
		if (!puzzle || !session || session.status !== "ACTIVE" || solved) return;
		const timer = setInterval(() => {
			setElapsedMs((current) => current + 1000);
		}, 1000);
		return () => clearInterval(timer);
	}, [puzzle, session, solved]);

	useEffect(
		() => () => {
			if (wrongTimer.current) clearTimeout(wrongTimer.current);
		},
		[],
	);

	const saveConfidence = async (value: number) => {
		if (!puzzle || !session || confidenceSaved) return;
		setConfidence(value);
		setConfidenceError(null);
		try {
			await puzzlesApi.setConfidence(puzzle.id, session.sessionId, value);
			setConfidenceSaved(true);
		} catch (err) {
			setConfidence(null);
			setConfidenceError(
				err instanceof PuzzleApiError
					? err.message
					: "Confidence could not be saved.",
			);
		}
	};

	const flashWrong = (square: string) => {
		setWrongSquare(square);
		if (wrongTimer.current) clearTimeout(wrongTimer.current);
		wrongTimer.current = setTimeout(() => setWrongSquare(null), 1200);
	};

	/** The clicked move → UCI. Puzzles auto-promote to a queen. */
	const submitMove = async (from: Square, to: Square) => {
		if (!puzzle || submitting || solved) return;
		const chess = new Chess(fen);
		const legal = (chess.moves({ square: from, verbose: true }) as Move[]).find(
			(m) => m.to === to,
		);
		if (!legal) return;
		const uci = `${from}${to}${legal.promotion ? "q" : ""}`;

		setSubmitting(true);
		setMessage(null);
		const token = puzzleToken.current;
		try {
			const result = await puzzlesApi.attempt(puzzle.id, {
				sessionId: puzzle.sessionId,
				fen,
				move: uci,
			});
			// The user moved on to another puzzle while this was in flight.
			if (token !== puzzleToken.current) return;
			setSession(result.session);
			setElapsedMs(result.session.elapsedMs);
			// A hint is for the move that was just played; the next step needs
			// its own hint.
			setHint(null);

			if (!result.correct) {
				flashWrong(to);
				setMessage("Not the move: try again.");
				playMoveSound("wrong_move");
				return;
			}

			// Correct: the server's reply is the next position. On the final
			// ply there is no reply, so apply the player's own move locally.
			const next = new Chess(fen);
			next.move({ from, to, promotion: legal.promotion ?? undefined });
			setFen(result.reply?.fen ?? next.fen());
			setLastMove(
				result.reply
					? [result.reply.uci.slice(0, 2), result.reply.uci.slice(2, 4)]
					: [from, to],
			);

			if (result.solved) {
				playMoveSound("puzzle_solved");
				setSolved({
					solution: result.solution ?? [],
					retries: result.retries,
					durationMs: result.durationMs,
					hints: result.session.hintsUsed,
				});
				refreshStats();
			} else {
				playMoveSound(legal.captured ? "capture" : "move");
				setMessage("Correct: keep going.");
			}
		} catch (err) {
			if (token !== puzzleToken.current) return;
			if (err instanceof PuzzleApiError && err.status === 410) {
				playMoveSound("puzzle_timedout");
			}
			setMessage(
				err instanceof PuzzleApiError
					? err.message
					: "The backend did not answer. Try the move again.",
			);
		} finally {
			setSubmitting(false);
		}
	};

	/** Ask the server for the next hint level. One request per click. */
	const requestHint = async () => {
		if (!puzzle || !session || hintLoading || submitting || solved) return;
		if (session.hintsUsed >= 3) return;
		setHintLoading(true);
		setHintError(null);
		const token = puzzleToken.current;
		try {
			const result = await puzzlesApi.hint(puzzle.id, puzzle.sessionId);
			if (token !== puzzleToken.current) return;
			setHint({
				level: result.level,
				text: result.text,
				square: result.square,
			});
			setSession(result.session);
			setElapsedMs(result.session.elapsedMs);
		} catch (err) {
			if (token !== puzzleToken.current) return;
			setHintError(
				err instanceof PuzzleApiError
					? err.message
					: "Could not load a hint. Try again.",
			);
		} finally {
			setHintLoading(false);
		}
	};

	const onMoveAttempt = (from: Square, to: Square): boolean => {
		void submitMove(from, to);
		return true;
	};

	const nextPuzzle = () => setReload((n) => n + 1);

	// Feedback lives in the panel below; the status line only says whose move it is.
	const status = solved
		? "Solved."
		: submitting
			? "Checking…"
			: "Your move: find the best continuation.";

	/**
	 * Name both sides on the board itself: your colour carries the accent ring
	 * and the server's theme labels, the other side is simply the puzzle. The
	 * board stays oriented to your colour, so your side is always at the bottom.
	 */
	const themeBadges = puzzle
		? puzzle.themes.slice(0, 6).map(puzzleThemeLabel)
		: [];
	const playerSide = {
		name: "You",
		label: puzzle?.playerColor === "b" ? "Black" : "White",
		badges: themeBadges,
		emphasis: true,
	};
	const opponentSide = {
		name: "Puzzle",
		label: puzzle?.playerColor === "b" ? "White" : "Black",
	};

	return (
		<div className="grid w-full grid-cols-1 gap-6 xl:grid-cols-[minmax(0,720px)_minmax(0,1fr)] xl:items-start">
			<div
				className={`flex w-full min-w-0 flex-col gap-3 ${puzzle ? "lg:sticky lg:top-20" : ""}`}
			>
				{puzzle ? (
					<Chessboard
						position={fen}
						orientation={puzzle.playerColor}
						showCoordinates
						mounted
						disabled={loading || submitting || Boolean(solved)}
						playableColor={puzzle.playerColor}
						playerDetails={
							puzzle.playerColor === "w"
								? { white: playerSide, black: opponentSide }
								: { white: opponentSide, black: playerSide }
						}
						lastMove={lastMove}
						squareClasses={{
							...(wrongSquare ? { [wrongSquare]: "square-wrong" } : {}),
							...(hint?.square ? { [hint.square]: "square-hint" } : {}),
						}}
						onMoveAttempt={onMoveAttempt}
					/>
				) : (
					<div className="flex aspect-square w-full max-w-[640px] items-center justify-center rounded-[var(--radius-panel)] border border-seam bg-panel">
						{loading ? (
							<span className="flex items-center gap-2 text-xs text-dim">
								<Spinner size="sm" label="Loading puzzle" />
								Finding a puzzle…
							</span>
						) : (
							<span className="text-xs text-dim">
								No puzzle loaded.
							</span>
						)}
					</div>
				)}

				<div className="flex flex-wrap items-center gap-2">
					<Button onClick={nextPuzzle} size="sm" variant="secondary">
						<Icon path={mdiRefresh} size="0.875rem" className="shrink-0" />
						Next puzzle
					</Button>
					<span className="ml-auto flex items-center gap-1.5 text-xs text-dim">
						{submitting && (
							<Spinner size="sm" label="Checking move" />
						)}
						{status}
					</span>
				</div>

				{error && (
					<div className="flex flex-wrap items-center gap-2">
						<Message kind="err">{error}</Message>
						<Button size="sm" onClick={nextPuzzle}>
							Retry
						</Button>
					</div>
				)}
			</div>

			<div className="flex min-w-0 flex-col gap-4">
				<Panel>
					<PanelHeader
						action={
							puzzle ? (
								<Badge tone="accent">{puzzle.rating}</Badge>
							) : undefined
						}
					>
						Puzzle
					</PanelHeader>
					<PanelBody className="flex flex-col gap-3">
						<div className="flex flex-col gap-3">
							<div>
								<span className="mb-1.5 block text-xs font-medium text-muted">
									Theme
								</span>
								<div
									role="tablist"
									aria-label="Puzzle theme filters"
									className="flex gap-1 overflow-x-auto border-b border-seam [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
								>
									{themeOptions.map((option) => {
										const active = option === theme;
										return (
											<button
												key={option}
												type="button"
												role="tab"
												aria-selected={active}
												onClick={() => setTheme(option)}
												className={`-mb-px border-b-2 px-2.5 py-1.5 text-[13px] whitespace-nowrap transition-colors duration-[var(--duration-fast)] ${
													active
														? "border-accent font-medium text-ink"
														: "border-transparent text-dim hover:text-muted"
												}`}
											>
												{option === "all"
													? "All themes"
													: puzzleThemeLabel(option)}
											</button>
										);
									})}
								</div>
							</div>
							<label className="flex w-44 flex-col gap-1.5">
								<span className="text-xs font-medium text-muted">
									Rating
								</span>
								<select
									value={band}
									onChange={(e) => setBand(e.target.value)}
									className="h-9 w-full rounded-[var(--radius-control)] border border-seam bg-inset px-2 text-sm text-ink hover:border-seam-strong focus:border-accent"
								>
									{BANDS.map((option) => (
										<option
											key={option.id}
											value={option.id}
										>
											{option.label}
										</option>
									))}
								</select>
							</label>
						</div>

						{/* Calibration: one confidence value per solve, before the first move. */}
						{puzzle && session && !solved && (
							<div className="flex flex-col gap-1.5 border-t border-seam pt-3">
								<span className="text-xs font-medium text-muted">
									How sure are you of the first move?
								</span>
								<div
									role="group"
									aria-label="Confidence"
									className="flex gap-1 rounded-[var(--radius-control)] border border-seam bg-inset p-1 shadow-[var(--lift-0)]"
								>
									{[20, 40, 60, 80, 100].map((value) => (
										<button
											key={value}
											type="button"
											aria-pressed={confidence === value}
											disabled={confidenceSaved || submitting}
											onClick={() => void saveConfidence(value)}
											className={`h-8 flex-1 rounded-[var(--radius-tight)] font-mono text-xs tabular-nums transition-colors duration-[var(--duration-fast)] disabled:cursor-not-allowed disabled:opacity-45 ${
												confidence === value
													? "bg-raised font-semibold text-ink shadow-[var(--lift-1)]"
													: "text-muted hover:text-ink"
											}`}
										>
											{value}%
										</button>
									))}
								</div>
								<p className="text-[11px] text-dim">
									{confidenceSaved
										? "Saved. This solve now counts on your calibration curve."
										: "Stated before your move, compared with the result later."}
								</p>
								{confidenceError && <Message kind="err">{confidenceError}</Message>}
							</div>
						)}

						<div className="flex flex-col gap-2">
							<div className="flex flex-wrap items-center gap-2">
								<Button
									size="sm"
									variant="secondary"
									onClick={requestHint}
									disabled={
										!puzzle ||
										!session ||
										hintLoading ||
										submitting ||
										Boolean(solved) ||
										session.hintsUsed >= 3
									}
									title={
										session && session.hintsUsed >= 3
											? "All three hint levels for this move are shown"
											: "Reveal the next hint level for this move"
									}
								>
									{hintLoading
										? "Hint loading…"
										: `Hint${session ? ` (${3 - session.hintsUsed} left)` : ""}`}
								</Button>
								<span className="text-xs text-dim">
									Hints come from the stored solution.
								</span>
							</div>
							<div aria-live="polite" className="flex flex-col gap-1">
								{hint && (
									<Message kind="info">
										<span className="mr-1 font-mono text-[11px] text-dim">
											L{hint.level}
										</span>
										{hint.text}
									</Message>
								)}
								{hintError && <Message kind="err">{hintError}</Message>}
							</div>
						</div>

						{puzzle && (
							<div className="flex flex-wrap gap-1.5">
								{puzzle.themes.slice(0, 6).map((t) => (
									<Badge key={t}>{puzzleThemeLabel(t)}</Badge>
								))}
							</div>
						)}

						<p className="text-xs leading-relaxed text-muted">
							{puzzle
								? `You are ${puzzle.playerColor === "w" ? "White" : "Black"}. Find ${puzzle.moveCount === 1 ? "the move" : `a ${puzzle.moveCount}-move sequence`}.`
								: "The server judges every move; a wrong answer leaves the position untouched."}
						</p>

						{session && (
							<dl className="grid grid-cols-3 gap-3 border-t border-seam pt-3">
								<div>
									<dt className="text-[11px] text-dim">This solve</dt>
									<dd className="font-mono text-[32px] leading-none font-medium text-ink tabular-nums">
										<time
											dateTime={`PT${Math.floor(elapsedMs / 1000)}S`}
											aria-label={`Elapsed ${durationLabel(elapsedMs)}`}
										>
											{formatDuration(elapsedMs)}
										</time>
									</dd>
								</div>
								<div>
									<dt className="text-[11px] text-dim">Wrong moves</dt>
									<dd className="text-sm font-medium text-ink">
										{session.wrongMoves}
									</dd>
								</div>
								<div>
									<dt className="text-[11px] text-dim">Hints used</dt>
									<dd className="text-sm font-medium text-ink">
										{session.hintsUsed}
									</dd>
								</div>
							</dl>
						)}

						{stats && (
							<dl className="grid grid-cols-3 gap-3 border-t border-seam pt-3">
								<div>
									<dt className="text-[11px] text-dim">
										Rating
									</dt>
									<dd className="text-sm font-medium text-ink">
										{stats.rating}
									</dd>
								</div>
								<div>
									<dt className="text-[11px] text-dim">
										Streak
									</dt>
									<dd>
										<Figure value={stats.streak} size="m" />
									</dd>
								</div>
								<div>
									<dt className="text-[11px] text-dim">
										Solved
									</dt>
									<dd className="text-sm font-medium text-ink">
										{stats.solved}
									</dd>
								</div>
							</dl>
						)}
					</PanelBody>
				</Panel>

				{solved && (
					<Panel>
						<PanelHeader>Solution</PanelHeader>
						<PanelBody className="flex flex-col gap-3">
							<p className="text-xs text-muted">
								Solved in {formatDuration(solved.durationMs ?? elapsedMs)}
								{solved.retries > 0
									? ` after ${solved.retries} ${solved.retries === 1 ? "retry" : "retries"}`
									: " first try"}
								{`, ${solved.hints} ${solved.hints === 1 ? "hint" : "hints"} used.`}
							</p>
							<ol className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-ink">
								{solved.solution.map((step, i) => (
									<li
										key={`${step.uci}-${i}`}
										className="flex gap-1"
									>
										{i % 2 === 0 && (
											<span className="text-dim">
												{Math.floor(i / 2) + 1}.
											</span>
										)}
										<span>{step.san}</span>
									</li>
								))}
							</ol>
							<div>
								<Button
									size="sm"
									variant="primary"
									onClick={nextPuzzle}
								>
									Next puzzle
								</Button>
							</div>
						</PanelBody>
					</Panel>
				)}

				{message && !solved && <Message kind="info">{message}</Message>}
			</div>
		</div>
	);
}

export default PuzzleSolver;
