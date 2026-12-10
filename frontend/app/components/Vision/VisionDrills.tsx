"use client";

import { Chess, type Square } from "chess.js";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
	Badge,
	Button,
	MetricCard,
	Panel,
	PanelBody,
	PanelHeader,
} from "@/app/components/ui";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const RANKS = [8, 7, 6, 5, 4, 3, 2, 1];
const SQUARES: Square[] = RANKS.flatMap((rank) =>
	FILES.map((file) => `${file}${rank}` as Square),
);

const randomSquare = (): Square =>
	SQUARES[Math.floor(Math.random() * SQUARES.length)]!;

/**
 * Legal knight jumps per square, read once from chess.js: a lone knight on a
 * bare board, with the kings parked in the corners of their own back rank.
 */
const KNIGHT_MOVES = Object.fromEntries(
	SQUARES.map((square) => {
		const chess = new Chess("7k/8/8/8/8/8/8/K7 w - - 0 1");
		chess.remove(square);
		chess.put({ type: "n", color: "w" }, square);
		const jumps = (
			chess.moves({ square, verbose: true }) as Array<{ to: Square }>
		).map((move) => move.to);
		return [square, jumps];
	}),
) as Record<Square, Square[]>;

/** Breadth-first over the knight graph: fewest legal jumps, or null. */
function shortestPath(from: Square, to: Square): number | null {
	const queue: Array<{ square: Square; depth: number }> = [
		{ square: from, depth: 0 },
	];
	const seen = new Set<Square>([from]);
	while (queue.length > 0) {
		const row = queue.shift()!;
		if (row.square === to) return row.depth;
		for (const next of KNIGHT_MOVES[row.square]) {
			if (seen.has(next)) continue;
			seen.add(next);
			queue.push({ square: next, depth: row.depth + 1 });
		}
	}
	return null;
}

/**
 * A bare board for the drills. It renders squares only: no position, no
 * pieces. The two drills test board vision, not chess knowledge.
 */
function VisionBoard({
	onPick,
	mark,
	disabled,
	label,
}: {
	onPick: (square: Square) => void;
	mark?: string | null;
	disabled?: boolean;
	label: string;
}) {
	return (
		<div
			className="grid w-full max-w-[420px] grid-cols-8 overflow-hidden rounded-[var(--radius-control)] border border-seam"
			role="grid"
			aria-label={label}
		>
			{RANKS.map((rank) =>
				FILES.map((file) => {
					const square = `${file}${rank}` as Square;
					const dark = (FILES.indexOf(file) + rank) % 2 === 0;
					return (
						<button
							key={square}
							type="button"
							role="gridcell"
							disabled={disabled}
							onClick={() => onPick(square)}
							aria-label={`Square ${square}`}
							className={`flex aspect-square items-center justify-center text-[10px] font-mono ${
								dark ? "bg-board-dark text-board-light" : "bg-board-light text-board-edge"
							} ${mark === square ? "outline outline-2 -outline-offset-2 outline-accent" : ""}`}
						>
							{file === "a" ? `${file}${rank}` : ""}
						</button>
					);
				}),
			)}
		</div>
	);
}

/** Random coordinate drilled against a 30 second clock. */
function CoordinateDrill() {
	const [target, setTarget] = useState<Square>(() => randomSquare());
	const [score, setScore] = useState(0);
	const [attempts, setAttempts] = useState(0);
	const [remaining, setRemaining] = useState(30);
	const [running, setRunning] = useState(false);
	const [last, setLast] = useState<"hit" | "miss" | null>(null);

	useEffect(() => {
		if (!running || remaining <= 0) return;
		const timer = setInterval(() => {
			setRemaining((value) => {
				if (value <= 1) {
					setRunning(false);
					return 0;
				}
				return value - 1;
			});
		}, 1000);
		return () => clearInterval(timer);
	}, [running, remaining]);

	const start = () => {
		setScore(0);
		setAttempts(0);
		setRemaining(30);
		setTarget(randomSquare());
		setLast(null);
		setRunning(true);
	};

	const pick = (square: Square) => {
		if (!running) return;
		setAttempts((value) => value + 1);
		const hit = square === target;
		if (hit) setScore((value) => value + 1);
		setLast(hit ? "hit" : "miss");
		setTarget(randomSquare());
	};

	return (
		<Panel>
			<PanelHeader
				action={<Badge tone={running ? "accent" : "neutral"}>{running ? `${remaining}s` : "Ready"}</Badge>}
			>
				Coordinates
			</PanelHeader>
			<PanelBody className="flex flex-col gap-3">
				<p className="text-sm text-ink" aria-live="polite">
					Find <span className="font-mono text-lg font-semibold text-accent">{target}</span>
					{last === "hit" ? " · correct" : last === "miss" ? " · missed" : ""}
				</p>
				<VisionBoard onPick={pick} disabled={!running} label="Coordinate board" />
				<div className="flex flex-wrap items-center gap-3">
					<Button size="sm" variant="primary" onClick={start}>
						{attempts > 0 && !running ? "Again" : "Start 30s"}
					</Button>
					<span className="font-mono text-xs tabular-nums text-muted">
						Score {score}/{attempts}
					</span>
				</div>
			</PanelBody>
		</Panel>
	);
}

/** Shortest-path practice: reach the target with legal knight moves. */
function KnightPathDrill() {
	const [from, setFrom] = useState<Square>(() => randomSquare());
	// The first target never equals the start square.
	const [target, setTarget] = useState<Square>(() =>
		from === "h8" ? "a8" : "h8",
	);
	const [moves, setMoves] = useState(0);
	const [done, setDone] = useState(false);
	const [best, setBest] = useState<number | null>(null);

	const targets = KNIGHT_MOVES[from];
	const shortest = useMemo(() => shortestPath(from, target), [from, target]);

	const newPuzzle = useCallback(() => {
		const start = randomSquare();
		let end = randomSquare();
		while (end === start) end = randomSquare();
		setFrom(start);
		setTarget(end);
		setMoves(0);
		setDone(false);
	}, []);



	const pick = (square: Square) => {
		if (done || !targets.includes(square)) return;
		setMoves((value) => value + 1);
		setFrom(square);
		if (square === target) {
			setDone(true);
			setBest((current) => (current === null || moves + 1 < current ? moves + 1 : current));
		}
	};

	return (
		<Panel>
			<PanelHeader
				action={
					<Badge tone={done ? "best" : "neutral"}>
						{done ? "Reached" : `${moves} moves`}
					</Badge>
				}
			>
				Knight path
			</PanelHeader>
			<PanelBody className="flex flex-col gap-3">
				<p className="text-sm text-ink">
					From <span className="font-mono text-accent">{from}</span> to{" "}
					<span className="font-mono text-accent">{target}</span>
					{shortest !== null && (
						<span className="text-xs text-muted"> · shortest is {shortest}</span>
					)}
				</p>
				<VisionBoard
					onPick={pick}
					mark={targets.includes(target) ? target : null}
					disabled={done}
					label="Knight path board"
				/>
				<div className="flex flex-wrap items-center gap-3">
					<Button size="sm" variant="primary" onClick={newPuzzle}>
						New route
					</Button>
					<span className="font-mono text-xs tabular-nums text-muted">
						Moves {moves}
						{best !== null ? ` · best ${best}` : ""}
					</span>
				</div>
			</PanelBody>
		</Panel>
	);
}

export function VisionDrills() {
	const [mode, setMode] = useState<"coords" | "knight">("coords");
	return (
		<div className="flex w-full flex-col gap-5">
			<div className="grid gap-3 sm:grid-cols-2">
				<MetricCard
					label="Coordinate drill"
					value="30s"
					hint="Hit as many named squares as you can. Speed comes from counting files and ranks, not guesswork."
				/>
				<MetricCard
					label="Knight path"
					value="≤ 5"
					hint="Move a knight to the target with legal jumps. Chess.js supplies the jumps."
					tone="accent"
				/>
			</div>
			<div className="flex gap-1" role="group" aria-label="Vision drill">
				<Button
					size="sm"
					variant={mode === "coords" ? "primary" : "secondary"}
					onClick={() => setMode("coords")}
				>
					Coordinates
				</Button>
				<Button
					size="sm"
					variant={mode === "knight" ? "primary" : "secondary"}
					onClick={() => setMode("knight")}
				>
					Knight path
				</Button>
			</div>
			{mode === "coords" ? <CoordinateDrill /> : <KnightPathDrill />}
		</div>
	);
}

export default VisionDrills;
