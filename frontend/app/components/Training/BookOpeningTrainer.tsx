"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Chess, type Square } from "chess.js";
import { Chessboard } from "../Chessboard/Chessboard";
import Icon from "@mdi/react";
import { mdiRefresh } from "@mdi/js";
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
	TrainingApiError,
	trainingApi,
	type BookOpeningDrill,
	type TrainingColor,
	type TrainingOverview,
} from "@/app/lib/trainingApi";
import { STARTING_FEN } from "@/app/core/types";

const colourName = (color: TrainingColor) =>
	color === "w" ? "White" : "Black";

/** The two squares of the last move in a SAN line, for the board mark. */
export function lastMoveSquares(line: string[]): string[] {
	if (line.length === 0) return [];
	try {
		const chess = new Chess();
		for (let i = 0; i < line.length - 1; i++) chess.move(line[i]);
		const move = chess.move(line[line.length - 1]);
		return move ? [move.from, move.to] : [];
	} catch {
		return [];
	}
}

/** The squares of a SAN move in a position, for the expected-move hint. */
export function squaresForSan(fen: string, san: string): string[] {
	try {
		const move = new Chess(fen).move(san);
		return move ? [move.from, move.to] : [];
	} catch {
		return [];
	}
}

/** How many of the line's plies are yours. */
function yourMovesPlayed(line: string[], color: TrainingColor): number {
	return line.filter((_, i) => (i % 2 === 0) === (color === "w")).length;
}

/**
 * `/training`: book opening drills judged by the server.
 *
 * The board is controlled: a click becomes a SAN move and goes to the
 * attempt endpoint. Only a correct answer advances, and the server applies the
 * opponent's book reply, so the client never guesses a book move.
 */
export function BookOpeningTrainer() {
	const [color, setColor] = useState<TrainingColor>("w");
	const [drill, setDrill] = useState<BookOpeningDrill | null>(null);
	const [line, setLine] = useState<string[]>([]);
	const [fen, setFen] = useState(STARTING_FEN);
	const [lastMove, setLastMove] = useState<string[]>([]);
	const [loading, setLoading] = useState(true);
	const [submitting, setSubmitting] = useState(false);
	const [completed, setCompleted] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [message, setMessage] = useState<string | null>(null);
	const [expected, setExpected] = useState<string | null>(null);
	const [hintSquares, setHintSquares] = useState<string[]>([]);
	const [wrongSquare, setWrongSquare] = useState<string | null>(null);
	const [overview, setOverview] = useState<TrainingOverview | null>(null);
	const wrongTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	/** Drops replies for a line that is no longer on screen. */
	const loadToken = useRef(0);

	const refreshOverview = useCallback(() => {
		trainingApi
			.overview()
			.then(setOverview)
			.catch(() => {
				/* signed out or offline: the strip simply has no numbers */
			});
	}, []);

	const load = useCallback(
		(nextColor: TrainingColor) => {
			let cancelled = false;
			const token = ++loadToken.current;
			setLoading(true);
			setError(null);
			setMessage(null);
			setDrill(null);
			setCompleted(false);
			setExpected(null);
			setHintSquares([]);
			setLastMove([]);
			setWrongSquare(null);

			trainingApi
				.next(nextColor)
				.then((next) => {
					if (cancelled || token !== loadToken.current) return;
					setDrill(next);
					setLine(next.line);
					setFen(next.fen);
				})
				.catch((err) => {
					if (cancelled || token !== loadToken.current) return;
					setError(
						err instanceof TrainingApiError
							? err.message
							: "Could not load a book opening. Is the backend running?",
					);
				})
				.finally(() => {
					if (!cancelled) setLoading(false);
				});
			refreshOverview();

			return () => {
				cancelled = true;
			};
		},
		[refreshOverview],
	);

	useEffect(() => load(color), [color, load]);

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

	const submit = async (from: Square, to: Square) => {
		if (!drill || submitting || completed) return;
		const chess = new Chess(fen);
		const played = chess.move({ from, to, promotion: "q" });
		if (!played) return;

		setSubmitting(true);
		setMessage(null);
		setExpected(null);
		setHintSquares([]);
		try {
			const result = await trainingApi.attempt(drill.id, {
				color,
				line,
				move: played.san,
			});
			if (result.correct) {
				setLine(result.line);
				setFen(result.fen);
				setLastMove(lastMoveSquares(result.line));
				if (result.completed) {
					setCompleted(true);
					setMessage("Book line complete.");
				} else {
					setMessage(
						result.line.length > line.length + 1
							? `Correct. The book reply is ${result.line[result.line.length - 1]}.`
							: "Correct.",
					);
				}
			} else {
				setExpected(result.expected);
				flashWrong(to);
				setHintSquares(
					result.expected ? squaresForSan(fen, result.expected) : [],
				);
				setMessage(
					result.expected
						? `The book move is ${result.expected}. Try again.`
						: "Not the book move. Try again.",
				);
			}
		} catch (err) {
			setMessage(
				err instanceof TrainingApiError
					? err.message
					: "The backend did not answer. Try the move again.",
			);
		} finally {
			setSubmitting(false);
			// The server just stored this attempt, so the strip must not keep
			// showing the totals from when the line loaded.
			refreshOverview();
		}
	};

	const onMoveAttempt = (from: Square, to: Square): boolean => {
		void submit(from, to);
		return true;
	};

	const played = yourMovesPlayed(line, color);
	const yourMoves = drill?.yourMoves ?? 0;
	const progress = drill
		? `${played} of ${yourMoves} of your moves`
		: "No line loaded";
	const status = completed
		? "Line complete."
		: submitting
			? "Checking…"
			: `Your move as ${colourName(color)}.`;

	return (
		<div className="grid w-full grid-cols-1 gap-6 lg:grid-cols-[minmax(0,720px)_minmax(0,1fr)] lg:items-start">
			<div className="flex w-full min-w-0 flex-col gap-3 lg:sticky lg:top-20">
				{drill ? (
					<Chessboard
						position={fen}
						orientation={color}
						showCoordinates
						disabled={loading || submitting || completed}
						playableColor={color}
						lastMove={lastMove}
						squareClasses={{
							...(wrongSquare ? { [wrongSquare]: "square-wrong" } : {}),
							...Object.fromEntries(
								hintSquares.map((square) => [square, "square-hint"]),
							),
						}}
						onMoveAttempt={onMoveAttempt}
					/>
				) : (
					<div className="flex aspect-square w-full max-w-[640px] items-center justify-center rounded-[3px] border border-seam bg-panel">
						{loading ? (
							<span className="flex items-center gap-2 text-xs text-dim">
								<Spinner size="sm" label="Loading book opening" />
								Finding a book line…
							</span>
						) : (
							<span className="max-w-[32ch] px-4 text-center text-xs text-dim">
								No book opening loaded.
							</span>
						)}
					</div>
				)}

				<div className="flex flex-wrap items-center gap-2">
					<Button
						onClick={() => load(color)}
						size="sm"
						variant="secondary"
						disabled={loading}
					>
						<Icon path={mdiRefresh} size="0.875rem" className="shrink-0" />
						Next line
					</Button>
					<span className="ml-auto flex items-center gap-1.5 text-xs text-dim">
						{submitting && <Spinner size="sm" label="Checking move" />}
						{status}
					</span>
				</div>

				{error && (
					<div className="flex flex-wrap items-center gap-2">
						<Message kind="err">{error}</Message>
						<Button size="sm" onClick={() => load(color)}>
							Retry
						</Button>
					</div>
				)}
			</div>

			<div className="flex min-w-0 flex-col gap-4">
				<Panel>
					<PanelHeader
						action={
							drill?.eco ? <Badge tone="accent">{drill.eco}</Badge> : undefined
						}
					>
						Book openings
					</PanelHeader>
					<PanelBody className="flex flex-col gap-3">
						<div className="flex flex-wrap items-center gap-2">
							<span className="text-[11px] font-medium text-dim">
								Train as
							</span>
							<div
								role="group"
								aria-label="Training colour"
								className="flex gap-1"
							>
								{(["w", "b"] as const).map((side) => (
									<Button
										key={side}
										size="sm"
										variant={color === side ? "primary" : "secondary"}
										aria-pressed={color === side}
										onClick={() => setColor(side)}
									>
										{colourName(side)}
									</Button>
								))}
							</div>
						</div>

						{drill ? (
							<>
								<div>
									<p className="text-sm font-medium text-ink">{drill.name}</p>
									<p className="mt-1 text-xs text-muted">
										You are {colourName(color)}. The server applies the
										opponent&apos;s book replies after your move.
									</p>
								</div>
								<div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-seam pt-3">
									<span className="text-xs text-muted">{progress}</span>
									<span className="font-mono text-[11px] text-dim">
										{drill.plies} plies in the book line
									</span>
								</div>
								<p className="text-xs leading-relaxed text-muted">
									{completed
										? "This line is done. Start the next one, or switch sides and train it again."
										: expected
											? "The book move is marked on the board. Retry it, or move on."
											: "Find the book move. A wrong move stays on the board for another try."}
								</p>
							</>
						) : (
							<p className="text-sm text-muted">
								{loading
									? "Finding a book line…"
									: "No book opening is stored yet. Seed the Lichess book first."}
							</p>
						)}

						{message && <Message kind="info">{message}</Message>}
					</PanelBody>
				</Panel>

				<Panel>
					<PanelHeader>Your practice</PanelHeader>
					<PanelBody className="flex flex-col gap-3">
						{overview ? (
							<>
								<dl className="grid grid-cols-3 gap-3">
									<div>
										<dt className="text-[11px] text-dim">Moves tried</dt>
										<dd className="font-mono text-sm font-medium text-ink">
											{overview.attempts}
										</dd>
									</div>
									<div>
										<dt className="text-[11px] text-dim">Accuracy</dt>
										<dd className="font-mono text-sm font-medium text-ink">
											{overview.attempts > 0 ? `${overview.accuracy}%` : "–"}
										</dd>
									</div>
									<div>
										<dt className="text-[11px] text-dim">Lines done</dt>
										<dd className="font-mono text-sm font-medium text-ink">
											{overview.completed}
										</dd>
									</div>
								</dl>
								<ul className="divide-y divide-seam border-t border-seam">
									{overview.lines.length === 0 ? (
										<li className="py-3 text-xs text-dim">
											No drills stored yet.
										</li>
									) : (
										overview.lines.slice(0, 5).map((row) => (
											<li
												key={row.id}
												className="flex items-center justify-between gap-3 py-2"
											>
												<span className="min-w-0 truncate text-xs text-ink">
													{row.name}
												</span>
												<span className="shrink-0 font-mono text-[11px] text-dim">
													{row.correct}/{row.attempts}
												</span>
											</li>
										))
									)}
								</ul>
							</>
						) : (
							<p className="text-xs text-dim">
								Practice totals appear once you answer your first move.
							</p>
						)}
					</PanelBody>
				</Panel>
			</div>
		</div>
	);
}

export default BookOpeningTrainer;
