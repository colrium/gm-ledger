"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Chess, type Square } from "chess.js";
import { Chessboard } from "../Chessboard/Chessboard";
import { OpeningWalkthrough } from "./OpeningWalkthrough";
import { ReviewQueue } from "./ReviewQueue";
import { formatLine, lastMoveSquares, squaresForSan } from "@/app/lib/sanLine";
import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import { mdiChevronLeft, mdiRefresh } from "@mdi/js";
import {
	Badge,
	Button,
	Input,
	LeaderRow,
	Message,
	Panel,
	PanelBody,
	PanelHeader,
	SegmentedTicks,
	Spinner,
} from "@/app/components/ui";
import {
	TrainingApiError,
	trainingApi,
	type BookOpeningDrill,
	type BookOpeningFamily,
	type BookOpeningOption,
	type BookOpeningPage,
	type ReviewCard,
	type ReviewQueue as ReviewQueueResponse,
	type ReviewQueueItem,
	type TrainingColor,
	type TrainingOverview,
} from "@/app/lib/trainingApi";
import { STARTING_FEN } from "@/app/core/types";

const colourName = (color: TrainingColor) =>
	color === "w" ? "White" : "Black";

/** The fields a chosen line needs to show its label and survive a side switch. */
type ChosenOpening = Pick<
	BookOpeningOption,
	"id" | "eco" | "name" | "plies"
>;

/** How many of the line's plies are yours. */
function yourMovesPlayed(line: string[], color: TrainingColor): number {
	return line.filter((_, i) => (i % 2 === 0) === (color === "w")).length;
}

/** How the completion panel says when the line comes back. */
const returnLabel = (days: number) =>
	days <= 1 ? "Back tomorrow." : `Back in ${days} days.`;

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
	/** The schedule the last review returned, shown when the line is done. */
	const [review, setReview] = useState<ReviewCard | null>(null);
	const [reviewError, setReviewError] = useState<string | null>(null);
	/** The due lines the panel last read, for "Next due line". */
	const [queue, setQueue] = useState<ReviewQueueResponse | null>(null);
	const [queueRefresh, setQueueRefresh] = useState(0);
	/** The line the user picked; null trains a random one. */
	const [selected, setSelected] = useState<ChosenOpening | null>(null);
	/** The picked line being shown move by move before practice. */
	const [walkthrough, setWalkthrough] = useState<BookOpeningOption | null>(null);
	const [pickerOpen, setPickerOpen] = useState(false);
	const [query, setQuery] = useState("");
	/** Null until the picker's search answers. */
	const [optionsPage, setOptionsPage] = useState<BookOpeningPage | null>(null);
	/** Families shown while the search is empty and no family is open. */
	const [families, setFamilies] = useState<BookOpeningFamily[]>([]);
	const [browseBy, setBrowseBy] = useState<"family" | "eco">("family");
	const [family, setFamily] = useState<BookOpeningFamily | null>(null);
	const [listLoading, setListLoading] = useState(false);
	const openingId = selected?.id ?? null;
	const options = optionsPage?.items ?? [];
	const wrongTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	/** Drops replies for a line that is no longer on screen. */
	const loadToken = useRef(0);
	/**
	 * The pass in progress: whether any move was attempted, how many of your
	 * moves were wrong, and whether it has been written. A ref because a post
	 * must not race a re-render, the same shape as the bot game's turn guard.
	 */
	const pass = useRef({ started: false, wrong: 0, posted: false });

	const refreshOverview = useCallback(() => {
		trainingApi
			.overview()
			.then(setOverview)
			.catch(() => {
				/* signed out or offline: the strip simply has no numbers */
			});
	}, []);

	const load = useCallback(
		(nextColor: TrainingColor, nextOpeningId: string | null = null) => {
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
			setReview(null);
			setReviewError(null);
			pass.current = { started: false, wrong: 0, posted: false };

			trainingApi
				.next(nextColor, nextOpeningId ?? undefined)
				.then((next) => {
					if (token !== loadToken.current) return;
					setDrill(next);
					setLine(next.line);
					setFen(next.fen);
				})
				.catch((err) => {
					if (token !== loadToken.current) return;
					setError(
						err instanceof TrainingApiError
							? err.message
							: "Could not load a book opening. Is the backend running?",
					);
				})
				.finally(() => {
					if (token === loadToken.current) setLoading(false);
				});
			refreshOverview();
		},
		[refreshOverview],
	);

	useEffect(() => {
		// load's token makes any older reply a no-op, so no cleanup is needed.
		load(color, openingId);
	}, [color, openingId, load]);

	// With nothing typed the picker browses families; a search or an open
	// family lists lines. The search stays debounced so typing is cheap.
	useEffect(() => {
		if (!pickerOpen) return;
		let cancelled = false;
		const q = query.trim() || family?.key;

		if (!q) {
			setListLoading(true);
			trainingApi
				.families(color, browseBy)
				.then((items) => {
					if (!cancelled) setFamilies(items);
				})
				.catch(() => {
					if (!cancelled) setFamilies([]);
				})
				.finally(() => {
					if (!cancelled) setListLoading(false);
				});
			return () => {
				cancelled = true;
			};
		}

		const timer = setTimeout(() => {
			setListLoading(true);
			trainingApi
				.openings(color, q)
				.then((page) => {
					if (cancelled) return;
					setOptionsPage(page);
				})
				.catch(() => {
					if (cancelled) return;
					setOptionsPage(null);
				})
				.finally(() => {
					if (!cancelled) setListLoading(false);
				});
		}, 200);
		return () => {
			cancelled = true;
			clearTimeout(timer);
		};
	}, [pickerOpen, color, query, family, browseBy]);

	useEffect(
		() => () => {
			if (wrongTimer.current) clearTimeout(wrongTimer.current);
		},
		[],
	);

	/**
	 * Close the current pass and store its review once. A pass with no attempted
	 * move never started (a wrong move alone still counts), and a pass already
	 * written (finished, or written when it was left) is not sent again, so one
	 * pass writes exactly once.
	 */
	const endPass = (completedPass: boolean, started = pass.current.started) => {
		if (!drill || !started || pass.current.posted) return;
		pass.current.posted = true;
		void trainingApi
			.review(drill.id, {
				color,
				wrong: pass.current.wrong,
				completed: completedPass,
			})
			.then((card) => {
				setReview(card);
				setQueueRefresh((n) => n + 1);
			})
			.catch((err) => {
				setReviewError(
					err instanceof TrainingApiError
						? err.message
						: "Could not save this review. Your practice is still here.",
				);
			});
	};

	const chooseOpening = (option: BookOpeningOption) => {
		endPass(false);
		// Select now so the drill loads behind the walkthrough and is ready to
		// practise as soon as the user leaves it.
		setSelected(option);
		setWalkthrough(option);
		setPickerOpen(false);
	};

	// A review is recall, not a lesson: load the line as the colour it was
	// practised as and skip the walkthrough the picker shows first.
	const startReview = (item: ReviewQueueItem) => {
		endPass(false);
		setColor(item.color);
		setSelected(item);
		setWalkthrough(null);
		setPickerOpen(false);
		setFamily(null);
	};

	const chooseColor = (side: TrainingColor) => {
		endPass(false);
		// A one-ply line has no move for Black, so do not carry it over.
		if (side === "b" && selected && selected.plies < 2) setSelected(null);
		// Family counts are per colour, so start again at the family list.
		setFamily(null);
		setColor(side);
	};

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
			pass.current.started = true;
			if (result.correct) {
				setLine(result.line);
				setFen(result.fen);
				setLastMove(lastMoveSquares(result.line));
				if (result.completed) {
					setCompleted(true);
					setMessage("Book line complete.");
					// The completion is the pass, so it writes its review now.
					endPass(true, true);
				} else {
					setMessage(
						result.line.length > line.length + 1
							? `Correct. The book reply is ${result.line[result.line.length - 1]}.`
							: "Correct.",
					);
				}
			} else {
				pass.current.wrong += 1;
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

	// Another due line, not the one on the board, so the primary action after
	// a pass works through the queue instead of reloading the same line.
	const nextDue =
		queue?.items.find(
			(item) => !(item.id === drill?.id && item.color === color),
		) ?? null;

	const nextLine = () => {
		if (nextDue) {
			startReview(nextDue);
			return;
		}
		endPass(false);
		load(color, openingId);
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

	if (walkthrough) {
		return (
			<OpeningWalkthrough
				opening={walkthrough}
				color={color}
				onPractise={(option) => {
					setSelected(option);
					setWalkthrough(null);
				}}
				onCancel={() => setWalkthrough(null)}
			/>
		);
	}

	return (
		<div className="grid w-full grid-cols-1 gap-6 xl:grid-cols-[minmax(0,720px)_minmax(0,1fr)] xl:items-start">
			<div className="flex w-full min-w-0 flex-col gap-3 lg:sticky lg:top-20">
				{drill ? (
					<Chessboard
						position={fen}
						orientation={color}
						showCoordinates
						mounted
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
					<div className="flex aspect-square w-full max-w-[640px] items-center justify-center rounded-[var(--radius-panel)] border border-seam bg-panel">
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
						onClick={nextLine}
						size="sm"
						variant="secondary"
						disabled={loading}
					>
						<Icon path={mdiRefresh} size="0.875rem" className="shrink-0" />
						{nextDue ? "Next due line" : "Next line"}
					</Button>
					<span className="ml-auto flex items-center gap-1.5 text-xs text-dim">
						{submitting && <Spinner size="sm" label="Checking move" />}
						{status}
					</span>
				</div>

				{error && (
					<div className="flex flex-wrap items-center gap-2">
						<Message kind="err">{error}</Message>
						<Button size="sm" onClick={() => load(color, openingId)}>
							Retry
						</Button>
					</div>
				)}
			</div>

			<div className="flex min-w-0 flex-col gap-4">
				<ReviewQueue
					onStart={startReview}
					onQueue={setQueue}
					refreshKey={queueRefresh}
				/>

				<Panel>
					<PanelHeader
						action={
							drill?.eco ? <Badge tone="accent">{drill.eco}</Badge> : undefined
						}
					>
						Book openings
					</PanelHeader>
					<PanelBody className="flex flex-col gap-3">
						<div className="flex flex-col gap-2">
							<div className="flex items-center justify-between gap-2">
								<div className="min-w-0">
									<p className="text-[11px] font-medium text-dim">Opening</p>
									<p className="truncate text-sm text-ink">
										{selected
											? `${selected.eco ? `${selected.eco} ` : ""}${selected.name}`
											: "Any opening (random)"}
									</p>
								</div>
								<div className="flex shrink-0 gap-1.5">
									{selected && (
										<Button
											size="sm"
											variant="ghost"
											onClick={() => {
												endPass(false);
												setSelected(null);
											}}
										>
											Random
										</Button>
									)}
									<Button
										size="sm"
										variant="secondary"
										aria-expanded={pickerOpen}
										aria-controls="opening-picker"
										onClick={() => setPickerOpen((open) => !open)}
									>
										{pickerOpen ? "Close" : "Choose"}
									</Button>
								</div>
							</div>
							{pickerOpen && (
								<div id="opening-picker" className="flex flex-col gap-2">
									<Input
										type="search"
										value={query}
										onChange={(event) => {
											setQuery(event.target.value);
											setFamily(null);
										}}
										placeholder="Search by name or ECO"
										aria-label="Search book openings"
										autoComplete="off"
										className="h-8 text-xs"
									/>
									{query.trim() === "" && !family ? (
										<>
											<div className="flex items-center justify-between gap-2">
												<span className="text-[11px] font-medium text-dim">
													Browse
												</span>
												<div
													role="group"
													aria-label="Group openings by"
													className="flex gap-1"
												>
													{(["family", "eco"] as const).map((axis) => (
														<Button
															key={axis}
															size="sm"
															variant={browseBy === axis ? "primary" : "secondary"}
															aria-pressed={browseBy === axis}
															onClick={() => {
																setBrowseBy(axis);
																setFamily(null);
															}}
														>
															{axis === "family" ? "Name" : "ECO"}
														</Button>
													))}
												</div>
											</div>
											<ul
												aria-label="Opening families"
												className="max-h-48 overflow-y-auto rounded-[var(--radius-tight)] border border-seam"
											>
												{listLoading ? (
													<li className="px-2.5 py-2 text-xs text-dim">
														Loading families…
													</li>
												) : families.length === 0 ? (
													<li className="px-2.5 py-2 text-xs text-dim">
														No opening families found.
													</li>
												) : (
													families.map((item) => (
														<li
															key={item.key}
															className="border-b border-seam last:border-b-0"
														>
															<button
																type="button"
																onClick={() => setFamily(item)}
																aria-label={`${item.name}, ${item.count} ${item.count === 1 ? "line" : "lines"}`}
																className="flex w-full items-center justify-between gap-3 px-2.5 py-2 text-left text-xs text-muted transition-colors hover:bg-raised hover:text-ink focus-visible:bg-raised focus-visible:text-ink focus-visible:outline-none"
															>
																<span className="min-w-0 truncate">
																	{item.name}
																</span>
																<span className="shrink-0 font-mono text-[11px] text-dim">
																	{item.count}
																</span>
															</button>
														</li>
													))
												)}
											</ul>
										</>
									) : (
										<>
											{family && (
												<div className="flex items-center justify-between gap-2">
													<Button
														size="sm"
														variant="ghost"
														onClick={() => setFamily(null)}
													>
														<Icon
															path={mdiChevronLeft}
															size="0.875rem"
															className="shrink-0"
														/>
														Families
													</Button>
													<span className="min-w-0 truncate text-[11px] text-dim">
														{family.name}, {family.count}{" "}
														{family.count === 1 ? "line" : "lines"}
													</span>
												</div>
											)}
											<ul
												role="listbox"
												aria-label="Book openings"
												className="max-h-48 overflow-y-auto rounded-[var(--radius-tight)] border border-seam"
											>
										{listLoading ? (
											<li className="px-2.5 py-2 text-xs text-dim">
												Searching…
											</li>
										) : options.length === 0 ? (
											<li className="px-2.5 py-2 text-xs text-dim">
												No opening matches that search.
											</li>
										) : (
											options.map((option) => {
												const active = openingId === option.id;
												const line = formatLine(option.moves);
												return (
													<li key={option.id} role="none">
														<button
															type="button"
															role="option"
															aria-selected={active}
															aria-label={`${option.eco ? `${option.eco} ` : ""}${option.name}: ${line}`}
															onClick={() => chooseOpening(option)}
															className={`flex w-full items-center justify-between gap-3 px-2.5 py-2 text-left text-xs transition-colors ${
																active
																	? "bg-raised text-ink"
																	: "text-muted hover:bg-raised hover:text-ink"
															}`}
														>
															<span className="min-w-0 flex-1">
																<span className="block truncate">{option.name}</span>
																<span className="mt-0.5 block break-words font-mono text-[11px] leading-relaxed text-dim">
																	{line}
																</span>
															</span>
															<span className="shrink-0 font-mono text-[11px] text-dim">
																{option.yourMoves} of your moves
															</span>
														</button>
													</li>
												);
											})
										)}
																			</ul>
										{optionsPage?.approximate && (
											<p className="text-[11px] text-dim">
												No exact name match: showing the closest
												names.
											</p>
										)}
										{optionsPage?.truncated && (
											<p className="text-[11px] text-dim">
												{family
													? "Showing the first lines in this family."
													: "Showing the first matches. Type more of the name to narrow it."}
											</p>
										)}
										</>
									)}
								</div>
							)}
						</div>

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
										onClick={() => chooseColor(side)}
									>
										{colourName(side)}
									</Button>
								))}
							</div>
						</div>

						{drill ? (
							<>
								<div>
									<nav aria-label="Opening path">
										<ol className="flex flex-wrap items-baseline gap-x-1.5 font-mono text-[11px] text-dim tabular-nums">
											{drill.name.split(": ").map((segment, i, all) => (
												<li key={segment} className="flex items-baseline gap-1.5">
													{i > 0 && <span aria-hidden="true">/</span>}
													<span
														aria-current={i === all.length - 1 ? "step" : undefined}
														className={i === all.length - 1 ? "text-accent" : undefined}
													>
														{segment}
													</span>
												</li>
											))}
											<li aria-hidden="true" className="text-dim">
												· {completed ? "complete" : `move ${played + 1} of ${yourMoves}`}
											</li>
										</ol>
									</nav>
									<p className="mt-1.5 text-sm font-medium text-ink">{drill.name}</p>
									<p className="mt-1 text-xs text-muted">
										You are {colourName(color)}. The server applies the
										opponent&apos;s book replies after your move.
									</p>
								</div>
								<div className="flex flex-col gap-2 border-t border-seam pt-3">
									<div className="flex flex-wrap items-baseline justify-between gap-2">
										<span className="text-xs text-muted">{progress}</span>
										<span className="font-mono text-[11px] text-dim">
											{drill.plies} plies in the book line
										</span>
									</div>
									<SegmentedTicks
										value={played}
										max={Math.max(yourMoves, 1)}
										label={`${played} of ${yourMoves} of your moves played`}
									/>
								</div>
								<p className="text-xs leading-relaxed text-muted">
									{completed
										? review
											? `Line done. ${returnLabel(review.intervalDays)}`
											: "This line is done. Start the next one, or switch sides and train it again."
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
						{reviewError && <Message kind="err">{reviewError}</Message>}
					</PanelBody>
				</Panel>

				<Panel>
					<PanelHeader>Your practice</PanelHeader>
					<PanelBody className="flex flex-col gap-3">
						{overview ? (
							<>
								<div className="flex flex-col gap-2">
									<LeaderRow label="Moves tried" value={overview.attempts} />
									<LeaderRow
										label="Accuracy"
										value={overview.attempts > 0 ? `${overview.accuracy}%` : "–"}
									/>
									<LeaderRow label="Lines done" value={overview.completed} />
								</div>
								{overview.lines.length > 0 && (
									<p className="text-[11px] text-dim">
										Pick a line to train it again.
									</p>
								)}
								<ul className="divide-y divide-seam border-t border-seam">
									{overview.lines.length === 0 ? (
										<li className="py-3 text-xs text-dim">
											No drills stored yet.
										</li>
									) : (
										overview.lines.slice(0, 5).map((row) => (
											<li key={row.id}>
												<button
													type="button"
													onClick={() => {
													endPass(false);
													setSelected(row);
												}}
													aria-label={`Train ${row.name} again`}
													className="flex w-full items-center justify-between gap-3 py-2 text-left transition-colors hover:bg-raised focus-visible:bg-raised focus-visible:outline-none"
												>
													<span className="min-w-0 truncate text-xs text-ink">
														{row.name}
													</span>
													<span className="shrink-0 font-mono text-[11px] text-dim">
														{row.correct}/{row.attempts}
													</span>
												</button>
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
