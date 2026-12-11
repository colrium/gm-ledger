"use client";

import { useEffect, useMemo, useRef } from "react";
import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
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

	// Arrow-key stepping is bound in AnalysisWorkspace so it works from every
	// index tab, not only while the Moves tab is showing (M55).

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
				className={`relative flex h-7 items-center gap-1.5 rounded-[var(--radius-tight)] pr-1.5 pl-2.5 font-mono text-xs transition-colors duration-[var(--duration-fast)] ${
					active
						? "bg-accent text-accent-ink"
						: "text-muted hover:bg-raised hover:text-ink"
				}`}
			>
				{severity && severity !== "BEST" && (
					<span
						aria-hidden="true"
						className="absolute top-1 bottom-1 left-0 w-[2px] shrink-0"
						style={{
							background: active
								? "currentColor"
								: SEVERITY_VAR[severity],
						}}
					/>
				)}
				{san}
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
			className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] border border-seam bg-raised text-muted shadow-[var(--lift-1)] transition-colors duration-[var(--duration-fast)] hover:border-seam-strong hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
		>
			<Icon path={path} size="0.9375rem" className="shrink-0" />
		</button>
	);

	const atStart = currentPly === 0;
	const atEnd = currentPly === moves.length;

	return (
		<div className="flex flex-col gap-2">
			<div className="flex flex-wrap items-center gap-1">
				{transport(mdiPageFirst, "First move", first, atStart)}
				{transport(mdiChevronLeft, "Previous move", prev, atStart)}
				{transport(mdiChevronRight, "Next move", next, atEnd)}
				{transport(mdiPageLast, "Last move", last, atEnd)}
				<div className="ml-auto flex flex-wrap items-center gap-1">
					<button
						type="button"
						onClick={() => jumpToError(-1)}
						disabled={!hasPrevError}
						aria-label="Previous mistake"
						title="Previous mistake or blunder"
						className="flex h-8 items-center gap-1 rounded-[var(--radius-control)] border border-seam bg-raised px-2 text-[11px] text-muted shadow-[var(--lift-1)] transition-colors duration-[var(--duration-fast)] hover:border-seam-strong hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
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
						className="flex h-8 items-center gap-1 rounded-[var(--radius-control)] border border-seam bg-raised px-2 text-[11px] text-muted shadow-[var(--lift-1)] transition-colors duration-[var(--duration-fast)] hover:border-seam-strong hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
					>
						mistake
						<Icon path={mdiChevronRight} size="0.8125rem" className="shrink-0" />
					</button>
					<button
						type="button"
						onClick={flipOrientation}
						aria-label="Flip board"
						title="Flip board (F)"
						className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] border border-seam bg-raised text-muted shadow-[var(--lift-1)] transition-colors duration-[var(--duration-fast)] hover:border-seam-strong hover:text-ink"
					>
						<Icon path={mdiSwapVertical} size="0.9375rem" className="shrink-0" />
					</button>
				</div>
			</div>

			<div
				ref={listRef}
				className="plate-inset max-h-72 min-h-24 overflow-y-auto rounded-[var(--radius-control)] border border-seam bg-inset p-1"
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
								className="col-span-3 grid grid-cols-subgrid border-b border-seam last:border-b-0"
							>
								<span className="pl-1.5 font-mono text-[11px] text-muted">
									{row.number}.
								</span>
								{cell(row.white, (row.number - 1) * 2)}
								{cell(row.black, (row.number - 1) * 2 + 1)}
							</div>
						))}
					</div>
				)}
			</div>

			<p className="text-[11px] text-muted">
				<kbd className="rounded-[var(--radius-tight)] border border-seam px-1">←</kbd>{" "}
				<kbd className="rounded-[var(--radius-tight)] border border-seam px-1">→</kbd>{" "}
				step ·{" "}
				<kbd className="rounded-[var(--radius-tight)] border border-seam px-1">F</kbd>{" "}
				flip
			</p>
		</div>
	);
}

export default MoveNav;
