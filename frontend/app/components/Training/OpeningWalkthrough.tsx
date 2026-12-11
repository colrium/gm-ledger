"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Chess } from "chess.js";
import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import {
	mdiChevronLeft,
	mdiChevronRight,
	mdiPause,
	mdiPlay,
} from "@mdi/js";
import { Chessboard } from "../Chessboard/Chessboard";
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
	type BookOpeningOption,
	type BookOpeningVariation,
	type TrainingColor,
} from "@/app/lib/trainingApi";
import { formatLine, lastMoveSquares, plyLabel } from "@/app/lib/sanLine";

/** One move every this many milliseconds at normal pace. */
const STEP_MS = 900;
/** The two paces, as a multiple of normal speed; the button swaps them. */
const SPEEDS = { normal: 1, slow: 0.5 } as const;
/** Pause at the end of a line before the next variation starts. */
const VARIATION_PAUSE_MS = 1500;

interface OpeningWalkthroughProps {
	/** The line picked from the book list. */
	opening: BookOpeningOption;
	color: TrainingColor;
	/** Practise the variation on screen. */
	onPractise: (opening: BookOpeningOption) => void;
	/** Leave the walkthrough without starting a drill. */
	onCancel: () => void;
}

/**
 * Plays a selected book line and its family variations on the board before
 * practice. The board is view-only: the walkthrough owns the position and the
 * trainer then drills whichever variation the user picks.
 */
export function OpeningWalkthrough({
	opening,
	color,
	onPractise,
	onCancel,
}: OpeningWalkthroughProps) {
	const [variations, setVariations] = useState<BookOpeningVariation[]>([]);
	const [active, setActive] = useState(0);
	const [ply, setPly] = useState(0);
	const [playing, setPlaying] = useState(true);
	const [speed, setSpeed] = useState<number>(SPEEDS.normal);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	// Bumped by Retry to fetch the same line again.
	const [attempt, setAttempt] = useState(0);

	useEffect(() => {
		let cancelled = false;
		trainingApi
			.walkthrough(opening.id, color)
			.then((items) => {
				if (!cancelled) setVariations(items);
			})
			.catch((err) => {
				if (cancelled) return;
				setError(
					err instanceof TrainingApiError
						? err.message
						: "Could not load the variations for this line.",
				);
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});
		return () => {
			cancelled = true;
		};
	}, [opening.id, color, attempt]);

	const variation = variations[active] ?? null;
	const moves = useMemo(() => variation?.moves ?? [], [variation]);
	const advancing = playing && ply < moves.length;
	const finished = moves.length > 0 && ply >= moves.length;
	const hasNext = active < variations.length - 1;
	// Where the line on screen leaves the one the user picked, so the board
	// can name the branch at the ply it is played instead of just showing moves.
	const divergence =
		variation && !variation.selected && variation.divergesAtPly >= 0
			? { ply: variation.divergesAtPly, move: variation.divergesWith }
			: null;
	const divergencePlayed = divergence !== null && ply > divergence.ply;

	const stepBy = useCallback(
		(delta: number) =>
			setPly((current) =>
				Math.min(moves.length, Math.max(0, current + delta)),
			),
		[moves.length],
	);

	// Space mirrors the play button: resume where the tour stopped, or start a
	// finished line over, which is the only action left on the last variation.
	const togglePlay = useCallback(() => {
		if (finished) {
			setPly(0);
			setPlaying(true);
			return;
		}
		setPlaying((current) => !current);
	}, [finished]);

	// The analysis page already answers the arrow keys, so the walkthrough does
	// too, and space pauses or resumes the tour.
	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			const target = event.target as HTMLElement | null;
			if (
				target &&
				(target.tagName === "INPUT" ||
					target.tagName === "TEXTAREA" ||
					target.tagName === "SELECT" ||
					target.isContentEditable)
			) {
				return;
			}
			if (event.metaKey || event.ctrlKey || event.altKey) return;
			if (event.key === "ArrowLeft") {
				event.preventDefault();
				stepBy(-1);
			} else if (event.key === "ArrowRight") {
				event.preventDefault();
				stepBy(1);
			} else if (event.key === " ") {
				event.preventDefault();
				togglePlay();
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [stepBy, togglePlay]);

	// The computer plays the line once it loads; pause or step at any time.
	useEffect(() => {
		if (!advancing) return;
		const timer = setTimeout(
			() => setPly((current) => current + 1),
			STEP_MS / speed,
		);
		return () => clearTimeout(timer);
	}, [advancing, ply, speed]);

	// After a line finishes, the next variation plays on its own so the computer
	// walks the whole family. Pausing stops the tour; the last line settles on
	// Replay, because there is nothing left to play.
	useEffect(() => {
		if (!playing || !finished) return;
		const timer = setTimeout(() => {
			if (hasNext) {
				setActive((current) => current + 1);
				setPly(0);
			} else {
				setPlaying(false);
			}
		}, VARIATION_PAUSE_MS);
		return () => clearTimeout(timer);
	}, [playing, finished, hasNext]);

	const fen = useMemo(() => {
		const chess = new Chess();
		for (const san of moves.slice(0, ply)) chess.move(san);
		return chess.fen();
	}, [moves, ply]);

	const marked = useMemo(() => lastMoveSquares(moves.slice(0, ply)), [moves, ply]);

	const retry = () => {
		setVariations([]);
		setActive(0);
		setPly(0);
		setPlaying(true);
		setError(null);
		setLoading(true);
		setAttempt((current) => current + 1);
	};

	const chooseVariation = (index: number) => {
		setActive(index);
		setPly(0);
		setPlaying(true);
	};

	const replay = () => {
		setPly(0);
		setPlaying(true);
	};

	// One primary action at a time: stop the tour, resume it, move on to the
	// next variation, or replay a finished last line.
	const primary = playing
		? { label: "Pause", icon: mdiPause, onClick: () => setPlaying(false) }
		: finished && hasNext
			? {
					label: "Next variation",
					icon: mdiChevronRight,
					onClick: () => chooseVariation(active + 1),
				}
			: finished
				? { label: "Replay", icon: mdiPlay, onClick: replay }
				: { label: "Play", icon: mdiPlay, onClick: () => setPlaying(true) };

	return (
		<div className="grid w-full grid-cols-1 gap-6 xl:grid-cols-[minmax(0,720px)_minmax(0,1fr)] xl:items-start">
			<div className="flex w-full min-w-0 flex-col gap-3 lg:sticky lg:top-20">
				<Chessboard
					position={fen}
					orientation={color}
					showCoordinates
					mounted
					disabled
					lastMove={marked}
				/>

				<div className="flex flex-wrap items-center gap-2">
					<Button
						size="sm"
						variant="secondary"
						aria-label="Previous move"
						disabled={ply === 0}
						onClick={() => stepBy(-1)}
					>
						<Icon
							path={mdiChevronLeft}
							size="0.875rem"
							className="shrink-0"
						/>
					</Button>
					<Button size="sm" onClick={primary.onClick} disabled={moves.length === 0}>
						<Icon path={primary.icon} size="0.875rem" className="shrink-0" />
						{primary.label}
					</Button>
					{!playing && finished && hasNext && (
						<Button size="sm" variant="ghost" onClick={replay}>
							Replay
						</Button>
					)}
					<Button
						size="sm"
						variant="secondary"
						aria-label="Next move"
						disabled={ply >= moves.length}
						onClick={() => stepBy(1)}
					>
						<Icon
							path={mdiChevronRight}
							size="0.875rem"
							className="shrink-0"
						/>
					</Button>
					<Button
						size="sm"
						variant="secondary"
						aria-label={`Playback speed: ${speed}x`}
						onClick={() =>
							setSpeed(speed === SPEEDS.normal ? SPEEDS.slow : SPEEDS.normal)
						}
					>
						{speed}x
					</Button>
					{variations.length > 1 && (
						<span className="font-mono text-[11px] text-dim">
							Variation {active + 1} of {variations.length}
						</span>
					)}
					<span className="ml-auto font-mono text-[11px] text-dim">
						Move {ply} of {moves.length}
					</span>
				</div>

				<div
					aria-live="polite"
					className={`flex min-h-9 flex-wrap items-center gap-2 rounded-[var(--radius-tight)] border px-2.5 py-1.5 text-xs transition-colors ${
						divergencePlayed
							? "border-accent-line bg-accent-soft text-ink"
							: "border-seam text-muted"
					}`}
				>
					{divergencePlayed && divergence ? (
						<>
							<Badge tone="accent">Diverges</Badge>
							<span className="min-w-0 break-words">
								<span className="font-mono text-[11px]">
									{plyLabel(divergence.ply)} {divergence.move}
								</span>{" "}
								starts{" "}
								<span className="font-medium text-ink">
									{variation?.name}
								</span>
								{variation?.eco ? ` (${variation.eco})` : ""}.
							</span>
						</>
					) : divergence ? (
						<span className="min-w-0 break-words">
							Same as the chosen line until{" "}
							<span className="font-mono text-[11px]">
								{plyLabel(divergence.ply)} {divergence.move}
							</span>
							.
						</span>
					) : (
						<span className="min-w-0 break-words">
							This is the line you chose from the book.
						</span>
					)}
				</div>
			</div>

			<div className="flex min-w-0 flex-col gap-4">
				<Panel>
					<PanelHeader
						action={
							variation?.eco ? (
								<Badge tone="accent">{variation.eco}</Badge>
							) : undefined
						}
					>
						Opening walkthrough
					</PanelHeader>
					<PanelBody className="flex flex-col gap-3">
						{loading ? (
							<span className="flex items-center gap-2 text-xs text-dim">
								<Spinner size="sm" label="Loading variations" />
								Loading variations…
							</span>
						) : error ? (
							<div className="flex flex-col gap-2">
								<Message kind="err">{error}</Message>
								<div className="flex flex-wrap items-center gap-2">
									<Button size="sm" onClick={retry}>
										Retry
									</Button>
									<Button size="sm" variant="ghost" onClick={onCancel}>
										Choose another
									</Button>
								</div>
							</div>
						) : variation ? (
							<>
								<div>
									<p className="text-sm font-medium text-ink">
										{variation.name}
									</p>
									<p className="mt-1 break-words font-mono text-[11px] leading-relaxed text-muted">
										{formatLine(variation.moves)}
									</p>
									<p className="mt-1 text-xs text-muted">
										The variations play one after another: pause or
										step at any move (the arrow keys work too, space
										pauses), then practise the line on screen as{" "}
										{color === "w" ? "White" : "Black"}.
									</p>
								</div>

								{variations.length > 1 && (
									<div>
										<p className="text-[11px] font-medium text-dim">
											Variations
										</p>
										<ul className="mt-1 divide-y divide-seam border-y border-seam">
											{variations.map((item, index) => (
												<li key={item.id}>
													<button
														type="button"
														onClick={() => chooseVariation(index)}
														aria-current={index === active}
														aria-label={`${item.eco ? `${item.eco} ` : ""}${item.name}: ${formatLine(item.moves)}`}
														className={`flex w-full items-center justify-between gap-3 py-2 text-left text-xs transition-colors ${
															index === active
																? "text-ink"
																: "text-muted hover:bg-raised hover:text-ink"
														}`}
													>
														<span className="min-w-0">
															<span className="block truncate">
																{item.name}
																{item.selected && (
																	<span className="ml-1 text-[11px] text-dim">
																		(chosen)
																	</span>
																)}
															</span>
															<span className="mt-0.5 block truncate font-mono text-[11px] text-dim">
																{item.selected
																	? "no divergence"
																	: item.divergesAtPly >= 0
																		? `${plyLabel(item.divergesAtPly)} ${item.divergesWith}`
																		: ""}
															</span>
														</span>
														<span className="shrink-0 font-mono text-[11px] text-dim">
															{item.eco}
														</span>
													</button>
												</li>
											))}
										</ul>
									</div>
								)}

								<div className="flex flex-wrap items-center gap-2 border-t border-seam pt-3">
									<Button size="sm" onClick={() => onPractise(variation)}>
										Practise this line
									</Button>
									<Button size="sm" variant="ghost" onClick={onCancel}>
										Choose another
									</Button>
								</div>
							</>
						) : (
							<p className="text-xs text-dim">
								No variations are stored for this line.
							</p>
						)}
					</PanelBody>
				</Panel>
			</div>
		</div>
	);
}

export default OpeningWalkthrough;
