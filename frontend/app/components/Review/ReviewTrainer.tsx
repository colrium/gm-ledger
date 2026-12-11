"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Chess, type Move, type Square } from "chess.js";
import { Chessboard } from "../Chessboard/Chessboard";
import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import { mdiChevronRight } from "@mdi/js";
import {
	Badge,
	Button,
	Message,
	Panel,
	PanelBody,
	PanelHeader,
	Spinner,
	StackedQueue,
} from "@/app/components/ui";
import {
	ReviewApiError,
	reviewApi,
	type ReviewAttemptResult,
	type ReviewCard,
} from "@/app/lib/reviewApi";

const MAX_HINT_LEVEL = 2;

/**
 * `/review`: the spaced-repetition queue built from the player's own analysed
 * mistakes. It is the puzzle surface with a different source: the board is
 * controlled here, chess.js only forms the UCI of the clicked move, and the
 * server decides whether the move is right.
 */
export function ReviewTrainer() {
	const [cards, setCards] = useState<ReviewCard[]>([]);
	const [total, setTotal] = useState(0);
	const [index, setIndex] = useState(0);
	const [fen, setFen] = useState("");
	const [lastMove, setLastMove] = useState<string[]>([]);
	const [loading, setLoading] = useState(true);
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [message, setMessage] = useState<string | null>(null);
	const [wrongSquare, setWrongSquare] = useState<string | null>(null);
	const [result, setResult] = useState<ReviewAttemptResult | null>(null);
	const [hint, setHint] = useState<{
		level: number;
		text: string;
		square: string | null;
	} | null>(null);
	const [hintLevel, setHintLevel] = useState(0);
	const [hintLoading, setHintLoading] = useState(false);
	const [hintError, setHintError] = useState<string | null>(null);
	const [reload, setReload] = useState(0);
	const [revealed, setRevealed] = useState(false);
	const wrongTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	/** Bumped whenever a different card loads; stale replies are dropped. */
	const cardToken = useRef(0);

	const card = cards[index] ?? null;

	// The answer panel opens with a 200ms height transition once a result lands.
	useEffect(() => {
		if (!result) {
			setRevealed(false);
			return;
		}
		const frame = requestAnimationFrame(() => setRevealed(true));
		return () => cancelAnimationFrame(frame);
	}, [result, card?.id, index]);

	const openCard = useCallback((next: ReviewCard | null) => {
		cardToken.current += 1;
		setFen(next?.fenBefore ?? "");
		setLastMove([]);
		setResult(null);
		setMessage(null);
		setHint(null);
		setHintLevel(next?.hintLevel ?? 0);
		setHintError(null);
		setWrongSquare(null);
	}, []);

	const load = useCallback(() => {
		let cancelled = false;
		setLoading(true);
		setError(null);
		reviewApi
			.due(20)
			.then((queue) => {
				if (cancelled) return;
				setCards(queue.data);
				setTotal(queue.total);
				setIndex(0);
				openCard(queue.data[0] ?? null);
			})
			.catch((err) => {
				if (cancelled) return;
				setError(
					err instanceof ReviewApiError
						? err.message
						: "Could not load your review queue. Is the backend running?",
				);
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});
		return () => {
			cancelled = true;
		};
	}, [openCard]);

	useEffect(() => load(), [load, reload]);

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

	const nextCard = () => {
		const next = cards[index + 1];
		if (next) {
			setIndex(index + 1);
			openCard(next);
			return;
		}
		// The page is exhausted: re-read the queue, which now reflects what
		// was just answered.
		setReload((n) => n + 1);
	};

	const submitMove = async (from: Square, to: Square) => {
		if (!card || submitting || result?.correct) return;
		const chess = new Chess(fen);
		const legal = (chess.moves({ square: from, verbose: true }) as Move[]).find(
			(m) => m.to === to,
		);
		if (!legal) return;
		const uci = `${from}${to}${legal.promotion ? "q" : ""}`;

		setSubmitting(true);
		setMessage(null);
		const token = cardToken.current;
		try {
			const attempt = await reviewApi.attempt(card.id, { fen, move: uci });
			if (token !== cardToken.current) return;
			setResult(attempt);
			// A hint belonged to the move just tried; the next try needs its own.
			setHint(null);
			setHintLevel(0);
			setSubmitting(false);

			if (!attempt.correct) {
				flashWrong(to);
				setMessage("Not the move. This card comes back tomorrow.");
				return;
			}
			const next = new Chess(fen);
			next.move({ from, to, promotion: legal.promotion ?? undefined });
			setFen(next.fen());
			setLastMove([from, to]);
			setMessage(
				`Correct. Next review in ${attempt.interval} ${
					attempt.interval === 1 ? "day" : "days"
				}.`,
			);
		} catch (err) {
			if (token !== cardToken.current) return;
			setMessage(
				err instanceof ReviewApiError
					? err.message
					: "The backend did not answer. Try the move again.",
			);
		} finally {
			setSubmitting(false);
		}
	};

	const requestHint = async () => {
		if (!card || hintLoading || submitting || result?.correct) return;
		if (hintLevel >= MAX_HINT_LEVEL) return;
		setHintLoading(true);
		setHintError(null);
		const token = cardToken.current;
		try {
			const next = await reviewApi.hint(card.id);
			if (token !== cardToken.current) return;
			setHint(next);
			setHintLevel(next.level);
		} catch (err) {
			if (token !== cardToken.current) return;
			setHintError(
				err instanceof ReviewApiError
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

	const status = result?.correct
		? "Correct."
		: submitting
			? "Checking…"
			: "Find the move the engine preferred.";

	if (loading && !card) {
		return (
			<p className="flex items-center gap-2 text-xs text-dim">
				<Spinner size="sm" label="Loading review queue" />
				Loading your review queue…
			</p>
		);
	}

	if (error) {
		return (
			<div className="flex flex-wrap items-center gap-2">
				<Message kind="err">{error}</Message>
				<Button size="sm" onClick={() => setReload((n) => n + 1)}>
					Retry
				</Button>
			</div>
		);
	}

	if (!card) {
		return (
			<Panel>
				<PanelHeader>Nothing due</PanelHeader>
				<PanelBody className="flex flex-col items-start gap-3">
					<p className="text-sm text-muted">
						No cards are due right now. New cards appear when an analysis
						finds a mistake with a clear better move.
					</p>
					<div className="flex flex-wrap gap-2">
						<Link href="/library">
							<Button size="sm" variant="secondary">
								Open the library
							</Button>
						</Link>
						<Link href="/progress">
							<Button size="sm" variant="secondary">
								See coaching
							</Button>
						</Link>
					</div>
				</PanelBody>
			</Panel>
		);
	}

	return (
		<div className="grid w-full grid-cols-1 gap-6 xl:grid-cols-[minmax(0,720px)_minmax(0,1fr)] xl:items-start">
			<div className="flex w-full min-w-0 flex-col gap-3 lg:sticky lg:top-20">
				<StackedQueue
					peek={[
						cards[index + 1] ? (
							<div key="next" className="flex h-full items-start p-5 text-sm text-muted">
								Next due card
							</div>
						) : null,
						cards[index + 2] ? (
							<div key="third" className="flex h-full items-start p-5 text-sm text-muted">
								Then another
							</div>
						) : null,
					].filter(Boolean)}
				>
				<Chessboard
					position={fen}
					orientation={card.sideToMove}
					showCoordinates
					mounted
					disabled={submitting || Boolean(result?.correct)}
					playableColor={card.sideToMove}
					lastMove={lastMove}
					squareClasses={{
						...(wrongSquare ? { [wrongSquare]: "square-wrong" } : {}),
						...(hint?.square ? { [hint.square]: "square-hint" } : {}),
					}}
					onMoveAttempt={onMoveAttempt}
				/>
				</StackedQueue>

				<div className="flex flex-wrap items-center gap-2">
					<Button onClick={nextCard} size="sm" variant="secondary">
						<Icon path={mdiChevronRight} size="0.875rem" className="shrink-0" />
						Next card
					</Button>
					<span className="ml-auto flex items-center gap-1.5 text-xs text-dim">
						{submitting && <Spinner size="sm" label="Checking move" />}
						{status}
					</span>
				</div>

				{message && (
					<Message kind={result?.correct ? "info" : "err"}>{message}</Message>
				)}
			</div>

			<div className="flex min-w-0 flex-col gap-4">
				<Panel>
					<PanelHeader
						action={
							card.classification ? (
								<Badge tone="accent">{card.classification}</Badge>
							) : undefined
						}
					>
						Review card {index + 1} of {cards.length}
					</PanelHeader>
					<PanelBody className="flex flex-col gap-3">
						<p className="text-sm text-muted">
							{card.source === "game" && card.san
								? `You played ${card.san} here in one of your games. Find what the engine wanted.`
								: "This position comes from your repertoire. Find the move that holds the line."}
						</p>

						<dl className="grid grid-cols-3 gap-3 border-t border-seam pt-3">
							<div>
								<dt className="text-[11px] text-dim">Due today</dt>
								<dd className="text-sm font-medium text-ink">{total}</dd>
							</div>
							<div>
								<dt className="text-[11px] text-dim">Interval</dt>
								<dd className="text-sm font-medium text-ink">
									{card.interval}d
								</dd>
							</div>
							<div>
								<dt className="text-[11px] text-dim">Lapses</dt>
								<dd className="text-sm font-medium text-ink">
									{card.lapses}
								</dd>
							</div>
						</dl>

						{card.gameId && (
							<Link
								href={`/analyze?gameId=${encodeURIComponent(card.gameId)}`}
								className="text-xs font-medium text-accent hover:underline"
							>
								Open the game this came from →
							</Link>
						)}

						<div className="flex flex-col gap-2 border-t border-seam pt-3">
							<div className="flex flex-wrap items-center gap-2">
								<Button
									size="sm"
									variant="secondary"
									onClick={requestHint}
									disabled={
										hintLoading ||
										submitting ||
										Boolean(result?.correct) ||
										hintLevel >= MAX_HINT_LEVEL
									}
									title={
										hintLevel >= MAX_HINT_LEVEL
											? "Both hint levels for this card are shown"
											: "Reveal the next hint level"
									}
								>
									{hintLoading
										? "Hint loading…"
										: `Hint (${MAX_HINT_LEVEL - hintLevel} left)`}
								</Button>
								<span className="text-xs text-dim">
									Hints come from the stored answer.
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
					</PanelBody>
				</Panel>

				<div className={`reveal-rows ${revealed ? "open" : ""}`}>
					<div>
				{result && (
					<Panel>
						<PanelHeader>
							{result.correct ? "Answer" : "The engine's move"}
						</PanelHeader>
						<PanelBody className="flex flex-col gap-2">
							<p className="text-sm text-ink">
								<span className="font-mono">{result.expected.san ?? result.expected.uci}</span>
								{result.pv.length > 1 && (
									<span className="text-muted">
										{" "}
										then {result.pv.slice(1).join(" ")}
									</span>
								)}
							</p>
							<p className="text-xs text-muted">
								{result.correct
									? `Passed. Interval is now ${result.interval} ${
											result.interval === 1 ? "day" : "days"
										}.`
									: "Failed. The interval resets to one day."}
							</p>
							<div>
								<Button size="sm" variant="primary" onClick={nextCard}>
									Next card
								</Button>
							</div>
						</PanelBody>
					</Panel>
				)}
					</div>
				</div>
			</div>
		</div>
	);
}

export default ReviewTrainer;
