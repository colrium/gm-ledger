"use client";

import { useEffect, useMemo, useRef } from "react";
import Icon from "@mdi/react";
import {
	mdiChevronLeft,
	mdiChevronRight,
	mdiPageFirst,
	mdiPageLast,
	mdiSwapVertical,
} from "@mdi/js";
import { plySeverities } from "@/app/lib/evalMath";
import { isError, SEVERITY_LABEL, SEVERITY_VAR } from "@/app/lib/severity";
import { useAnalysisStore } from "@/app/store/analysisStore";

/**
 * The move list and playback transport. Every control is a standard web
 * button, and the list is a real table of cells: move number, white's move,
 * black's move: with a severity dot on every measured move, and arrow-key
 * stepping bound at the window so study stays in flow.
 */
export function MoveNav() {
	const {
		moves,
		currentPly,
		goToPly,
		next,
		prev,
		first,
		last,
		flipOrientation,
		evals,
	} = useAnalysisStore();

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			const target = e.target as HTMLElement;
			if (
				target.tagName === "INPUT" ||
				target.tagName === "TEXTAREA" ||
				target.isContentEditable
			) {
				return;
			}
			if (e.metaKey || e.ctrlKey || e.altKey) return;
			if (e.key === "ArrowLeft") {
				e.preventDefault();
				prev();
			} else if (e.key === "ArrowRight") {
				e.preventDefault();
				next();
			} else if (e.key === "Home") {
				e.preventDefault();
				first();
			} else if (e.key === "End") {
				e.preventDefault();
				last();
			} else if (e.key === "f") {
				flipOrientation();
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [prev, next, first, last, flipOrientation]);

	const severities = useMemo(
		() => plySeverities(evals, moves.length),
		[evals, moves.length],
	);

	/** Plies the graph marks: mistakes and blunders, in game order. */
	const errorPlies = useMemo(
		() =>
			Object.entries(severities)
				.filter(([, severity]) => isError(severity))
				.map(([ply]) => Number(ply))
				.sort((a, b) => a - b),
		[severities],
	);

	const jumpToError = (direction: 1 | -1) => {
		const target =
			direction === 1
				? errorPlies.find((ply) => ply > currentPly)
				: [...errorPlies].reverse().find((ply) => ply < currentPly);
		if (target !== undefined) goToPly(target);
	};

	const hasPrevError = errorPlies.some((ply) => ply < currentPly);
	const hasNextError = errorPlies.some((ply) => ply > currentPly);

	const listRef = useRef<HTMLDivElement>(null);

	/**
	 * Keep the current cell inside the list without moving the page.
	 *
	 * `scrollIntoView` walks up every scrollable ancestor, including the
	 * document, so opening a game on a phone scrolled the board off the top of
	 * the screen. Scrolling the list container itself touches nothing else.
	 */
	useEffect(() => {
		const list = listRef.current;
		const el = list?.querySelector<HTMLElement>("[data-current='true']");
		if (!list || !el) return;
		const top = el.offsetTop - list.offsetTop;
		const bottom = top + el.offsetHeight;
		if (top < list.scrollTop) list.scrollTop = top;
		else if (bottom > list.scrollTop + list.clientHeight) {
			list.scrollTop = bottom - list.clientHeight;
		}
	}, [currentPly]);

	const rows: { number: number; white?: string; black?: string }[] = [];
	moves.forEach((san, i) => {
		if (i % 2 === 0) rows.push({ number: i / 2 + 1, white: san });
		else rows[rows.length - 1].black = san;
	});

	const cell = (san: string | undefined, ply: number) => {
		if (!san) return <span className="h-7" />;
		const active = currentPly === ply + 1;
		const severity = severities[ply + 1];
		return (
			<button
				type="button"
				onClick={() => goToPly(ply + 1)}
				data-current={active}
				title={
					severity ? `${SEVERITY_LABEL[severity]} move` : undefined
				}
				className={`flex h-7 items-center gap-1.5 rounded-[2px] px-1.5 font-mono text-xs transition-colors duration-100 ${
					active
						? "bg-accent text-accent-ink"
						: "text-muted hover:bg-raised hover:text-ink"
				}`}
			>
				{san}
				{severity && severity !== "BEST" && severity !== "GOOD" && (
					<span
						aria-hidden="true"
						className="h-1.5 w-1.5 shrink-0 rounded-full"
						style={{
							background: active
								? "currentColor"
								: SEVERITY_VAR[severity],
						}}
					/>
				)}
			</button>
		);
	};

	const transport = (
		path: string,
		label: string,
		handler: () => void,
		disabled: boolean,
	) => (
		<button
			type="button"
			onClick={handler}
			disabled={disabled}
			aria-label={label}
			title={label}
			className="flex h-8 w-8 items-center justify-center rounded-[3px] border border-seam bg-raised text-muted transition-colors hover:border-seam-strong hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
		>
			<Icon path={path} size="0.9375rem" className="shrink-0" />
		</button>
	);

	const atStart = currentPly === 0;
	const atEnd = currentPly === moves.length;

	return (
		<div className="flex flex-col gap-2">
			<div className="flex items-center gap-1">
				{transport(mdiPageFirst, "First move", first, atStart)}
				{transport(mdiChevronLeft, "Previous move", prev, atStart)}
				{transport(mdiChevronRight, "Next move", next, atEnd)}
				{transport(mdiPageLast, "Last move", last, atEnd)}
				<div className="ml-auto flex items-center gap-1">
					<button
						type="button"
						onClick={() => jumpToError(-1)}
						disabled={!hasPrevError}
						aria-label="Previous mistake"
						title="Previous mistake or blunder"
						className="flex h-8 items-center gap-1 rounded-[3px] border border-seam bg-raised px-2 text-[11px] text-muted transition-colors hover:border-seam-strong hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
					>
						<Icon path={mdiChevronLeft} size="0.8125rem" className="shrink-0" />
						mistake
					</button>
					<button
						type="button"
						onClick={() => jumpToError(1)}
						disabled={!hasNextError}
						aria-label="Next mistake"
						title="Next mistake or blunder"
						className="flex h-8 items-center gap-1 rounded-[3px] border border-seam bg-raised px-2 text-[11px] text-muted transition-colors hover:border-seam-strong hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
					>
						mistake
						<Icon path={mdiChevronRight} size="0.8125rem" className="shrink-0" />
					</button>
					<button
						type="button"
						onClick={flipOrientation}
						aria-label="Flip board"
						title="Flip board (F)"
						className="flex h-8 w-8 items-center justify-center rounded-[3px] border border-seam bg-raised text-muted transition-colors hover:border-seam-strong hover:text-ink"
					>
						<Icon path={mdiSwapVertical} size="0.9375rem" className="shrink-0" />
					</button>
				</div>
			</div>

			<div
				ref={listRef}
				className="max-h-72 min-h-24 overflow-y-auto rounded-[3px] border border-seam bg-inset p-1"
			>
				{rows.length === 0 ? (
					<p className="px-2 py-6 text-center text-xs text-dim">
						No moves loaded
					</p>
				) : (
					<div className="grid grid-cols-[1.75rem_1fr_1fr] items-center gap-x-0.5">
						{rows.map((row) => (
							<div
								key={row.number}
								className="col-span-3 grid grid-cols-subgrid"
							>
								<span className="pl-1.5 font-mono text-[11px] text-dim">
									{row.number}.
								</span>
								{cell(row.white, (row.number - 1) * 2)}
								{cell(row.black, (row.number - 1) * 2 + 1)}
							</div>
						))}
					</div>
				)}
			</div>

			<p className="text-[11px] text-dim">
				<kbd className="rounded-[2px] border border-seam px-1">←</kbd>{" "}
				<kbd className="rounded-[2px] border border-seam px-1">→</kbd>{" "}
				step ·{" "}
				<kbd className="rounded-[2px] border border-seam px-1">F</kbd>{" "}
				flip
			</p>
		</div>
	);
}

export default MoveNav;
