"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Chess, type Move, type Square } from "chess.js";
import { Chessboard } from "../Chessboard/Chessboard";
import { Icon } from "@/app/components/icons";
import {
	Badge,
	Button,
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
	type PuzzleStats,
} from "@/app/lib/puzzlesApi";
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
 * `/puzzles` — a tactics trainer backed by server-judged attempts.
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
	} | null>(null);
	const [stats, setStats] = useState<PuzzleStats | null>(null);
	const [reload, setReload] = useState(0);
	const startedAt = useRef(Date.now());
	const wrongTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

	const range = BANDS.find((b) => b.id === band) ?? BANDS[0]!;

	/** Load the next puzzle whenever the filters change or "Next" is pressed. */
	useEffect(() => {
		let cancelled = false;
		setLoading(true);
		setError(null);
		setMessage(null);
		setPuzzle(null);
		setSolved(null);
		setWrongSquare(null);

		puzzlesApi
			.next({
				...(theme === "all" ? {} : { theme }),
				...(range.min !== undefined ? { minRating: range.min } : {}),
				...(range.max !== undefined ? { maxRating: range.max } : {}),
			})
			.then((next) => {
				if (cancelled) return;
				setPuzzle(next);
				setFen(next.fen);
				setLastMove([]);
				startedAt.current = Date.now();
			})
			.catch((err) => {
				if (cancelled) return;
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

	useEffect(
		() => () => {
			if (wrongTimer.current) clearTimeout(wrongTimer.current);
		},
		[],
	);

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
		try {
			const result = await puzzlesApi.attempt(puzzle.id, {
				fen,
				move: uci,
				durationMs: Date.now() - startedAt.current,
			});

			if (!result.correct) {
				flashWrong(to);
				setMessage("Not the move — try again.");
				return;
			}

			// Correct: the server's reply is the next position. On the final
			// ply there is no reply, so apply the player's own move locally.
			const next = new Chess(fen);
			next.move({ from, to, promotion: legal.promotion ?? undefined });
			setFen(result.reply?.fen ?? next.fen());
			// Only an accepted move makes a sound: a wrong try just flashes.
			playMoveSound(legal.captured ? "capture" : "move");
			setLastMove(
				result.reply
					? [result.reply.uci.slice(0, 2), result.reply.uci.slice(2, 4)]
					: [from, to],
			);

			if (result.solved) {
				setSolved({
					solution: result.solution ?? [],
					retries: result.retries,
				});
				refreshStats();
			} else {
				setMessage("Correct — keep going.");
			}
		} catch (err) {
			setMessage(
				err instanceof PuzzleApiError
					? err.message
					: "The backend did not answer. Try the move again.",
			);
		} finally {
			setSubmitting(false);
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
			: "Your move — find the best continuation.";

	return (
		<div className="grid w-full grid-cols-1 gap-6 lg:grid-cols-[minmax(0,720px)_minmax(0,1fr)] lg:items-start">
			<div
				className={`flex w-full min-w-0 flex-col gap-3 ${puzzle ? "lg:sticky lg:top-20" : ""}`}
			>
				{puzzle ? (
					<Chessboard
						position={fen}
						orientation={puzzle.playerColor}
						showCoordinates
						disabled={loading || submitting || Boolean(solved)}
						playableColor={puzzle.playerColor}
						lastMove={lastMove}
						squareClasses={
							wrongSquare ? { [wrongSquare]: "square-wrong" } : {}
						}
						onMoveAttempt={onMoveAttempt}
					/>
				) : (
					<div className="flex aspect-square w-full max-w-[640px] items-center justify-center rounded-[3px] border border-seam bg-panel">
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
						<Icon name="refresh" size={14} />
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
						<div className="grid grid-cols-2 gap-3">
							<label className="flex flex-col gap-1.5">
								<span className="text-xs font-medium text-muted">
									Theme
								</span>
								<select
									value={theme}
									onChange={(e) => setTheme(e.target.value)}
									className="h-9 w-full rounded-[3px] border border-seam bg-inset px-2 text-sm text-ink hover:border-seam-strong focus:border-accent focus:outline-none"
								>
									{themeOptions.map((option) => (
										<option key={option} value={option}>
											{option === "all"
												? "All themes"
												: puzzleThemeLabel(option)}
										</option>
									))}
								</select>
							</label>
							<label className="flex flex-col gap-1.5">
								<span className="text-xs font-medium text-muted">
									Rating
								</span>
								<select
									value={band}
									onChange={(e) => setBand(e.target.value)}
									className="h-9 w-full rounded-[3px] border border-seam bg-inset px-2 text-sm text-ink hover:border-seam-strong focus:border-accent focus:outline-none"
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
									<dd className="text-sm font-medium text-ink">
										{stats.streak}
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
								Solved
								{solved.retries > 0
									? ` after ${solved.retries} ${solved.retries === 1 ? "retry" : "retries"}`
									: " first try"}
								.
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
