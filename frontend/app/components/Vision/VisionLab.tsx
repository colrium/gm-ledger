"use client";

import { Chess, type Square } from "chess.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import { mdiArrowRight } from "@mdi/js";
import {
	Badge,
	Button,
	ChartFrame,
	Figure,
	Input,
	LeaderRow,
	Message,
	Panel,
	PanelBody,
	PanelHeader,
	Sparkline,
	Spinner,
} from "@/app/components/ui";
import { BoardMount } from "@/app/components/Chessboard/BoardMount";
import { PieceComponent } from "@/app/components/Chessboard/PieceComponent";
import { VisionBoard, type SquareMark } from "./VisionBoard";
import {
	generateAttackRound,
	generateDiagonalRound,
	generateKnightPuzzle,
	generateSquareColourTarget,
	knightMovesFrom,
	levelSettings,
	mulberry32,
	randomSquare,
	scoreSetRound,
	VISION_DRILLS,
	type KnightPuzzle,
	type SetRound,
	type VisionDrill,
	type VisionMode,
} from "@/app/lib/vision/drills";
import {
	visionApi,
	type BlindfoldDiff,
	type BlindfoldNext,
	type BlindfoldPlacement,
	type StoredVisionResult,
	type VisionDrillStats,
	type VisionLevelState,
} from "@/app/lib/visionApi";

const DRILL_META: Record<VisionDrill, { label: string; detail: string }> = {
	COORDINATES: {
		label: "Coordinates",
		detail: "Name the square, tap it. Typed entry works too.",
	},
	KNIGHT_PATH: {
		label: "Knight path",
		detail: "Walk a knight to the target with legal jumps.",
	},
	SQUARE_COLOR: {
		label: "Square colour",
		detail: "Name a square, call it light or dark.",
	},
	DIAGONALS: {
		label: "Diagonals",
		detail: "Tap every square on a bishop's two diagonals.",
	},
	ATTACK_MAP: {
		label: "Attack map",
		detail: "Tap every square the shown piece attacks.",
	},
	BLINDFOLD: {
		label: "Blindfold recall",
		detail: "Memorise a real position, then rebuild it.",
	},
};

const pad = (value: number) => String(value).padStart(2, "0");
const mmss = (ms: number) => `${pad(Math.floor(ms / 60_000))}:${pad(Math.floor((ms % 60_000) / 1000))}`;

interface RunOutcome {
	drill: VisionDrill;
	level: number;
	mode: VisionMode;
	attempts: number;
	correct: number;
	score: number;
	durationMs: number;
	diff?: BlindfoldDiff;
	placements?: BlindfoldPlacement[];
	fen?: string;
	/** Blindfold attempts are already stored by their endpoint. */
	savedResult?: StoredVisionResult;
	savedLevelState?: VisionLevelState;
}

interface SummaryState extends RunOutcome {
	saving: boolean;
	saved: StoredVisionResult | null;
	levelState: VisionLevelState | null;
	saveError: string | null;
}

function Segmented<T extends string | number>({
	label,
	value,
	onChange,
	options,
}: {
	label: string;
	value: T;
	onChange: (next: T) => void;
	options: { value: T; label: string }[];
}) {
	return (
		<div
			role="group"
			aria-label={label}
			className="flex gap-1 rounded-[var(--radius-control)] border border-seam bg-inset p-1 shadow-[var(--lift-0)]"
		>
			{options.map((option) => (
				<button
					key={option.value}
					type="button"
					aria-pressed={value === option.value}
					onClick={() => onChange(option.value)}
					className={`h-8 flex-1 rounded-[var(--radius-tight)] px-2 text-[13px] font-medium whitespace-nowrap transition-colors duration-[var(--duration-fast)] ${
						value === option.value
							? "bg-raised text-ink shadow-[var(--lift-1)]"
							: "text-muted hover:text-ink"
					}`}
				>
					{option.label}
				</button>
			))}
		</div>
	);
}

/** Client pieces of a FEN, read through chess.js. */
function piecesOfFen(fen: string): BlindfoldPlacement[] {
	const chess = new Chess(fen);
	const out: BlindfoldPlacement[] = [];
	for (const row of chess.board()) {
		for (const cell of row) {
			if (cell) out.push({ square: cell.square, color: cell.color, type: cell.type });
		}
	}
	return out;
}

export function VisionLab() {
	const [stats, setStats] = useState<VisionDrillStats[] | null>(null);
	const [statsError, setStatsError] = useState(false);
	const [screen, setScreen] = useState<"picker" | "run" | "summary">("picker");
	const [drill, setDrill] = useState<VisionDrill>("COORDINATES");
	const [mode, setMode] = useState<VisionMode>("TIMED");
	const [timedSeconds, setTimedSeconds] = useState<30 | 60>(30);
	const [runKey, setRunKey] = useState(0);
	const [summary, setSummary] = useState<SummaryState | null>(null);
	const [historyDrill, setHistoryDrill] = useState<VisionDrill>("COORDINATES");

	const loadStats = useCallback(() => {
		visionApi
			.stats()
			.then((payload) => {
				setStats(payload.drills);
				setStatsError(false);
			})
			.catch(() => setStatsError(true));
	}, []);

	useEffect(() => {
		loadStats();
	}, [loadStats]);

	const statFor = (id: VisionDrill) => stats?.find((row) => row.drill === id) ?? null;
	const levelFor = (id: VisionDrill) =>
		statFor(id)?.levelState.recommendedLevel ?? 1;
	const ruleFor = (id: VisionDrill) =>
		statFor(id)?.levelState.rule ??
		`Pass level ${levelFor(id)} with 90% over your last three runs to move up. Three runs under 60% move down one level.`;

	const startRun = (next: VisionDrill) => {
		setDrill(next);
		setScreen("run");
		setRunKey((key) => key + 1);
	};

	const finishRun = useCallback(
		(outcome: RunOutcome) => {
			const base: SummaryState = {
				...outcome,
				saving: outcome.attempts > 0 && !outcome.savedResult,
				saved: outcome.savedResult ?? null,
				levelState: outcome.savedLevelState ?? null,
				saveError: null,
			};
			setSummary(base);
			setScreen("summary");
			if (outcome.attempts === 0 || outcome.savedResult) return;
			visionApi
				.storeResult({
					drill: outcome.drill,
					level: outcome.level,
					mode: outcome.mode,
					attempts: outcome.attempts,
					correct: outcome.correct,
					score: outcome.score,
					durationMs: outcome.durationMs,
					details: outcome.diff
						? { diff: outcome.diff, placements: outcome.placements }
						: undefined,
				})
				.then(({ result, levelState }) => {
					setSummary((current) =>
						current ? { ...current, saving: false, saved: result, levelState } : current,
					);
					loadStats();
				})
				.catch((err: Error) => {
					setSummary((current) =>
						current ? { ...current, saving: false, saveError: err.message } : current,
					);
				});
		},
		[loadStats],
	);

	const retrySave = useCallback(() => {
		if (!summary || summary.saved || summary.attempts === 0) return;
		const outcome = summary;
		setSummary({ ...summary, saving: true, saveError: null });
		visionApi
			.storeResult({
				drill: outcome.drill,
				level: outcome.level,
				mode: outcome.mode,
				attempts: outcome.attempts,
				correct: outcome.correct,
				score: outcome.score,
				durationMs: outcome.durationMs,
				details: outcome.diff
					? { diff: outcome.diff, placements: outcome.placements }
					: undefined,
			})
			.then(({ result, levelState }) => {
				setSummary((current) =>
					current ? { ...current, saving: false, saved: result, levelState } : current,
				);
				loadStats();
			})
			.catch((err: Error) => {
				setSummary((current) =>
					current ? { ...current, saving: false, saveError: err.message } : current,
				);
			});
	}, [summary, loadStats]);

	const historyStat = statFor(historyDrill);
	const historyValues = useMemo(
		() =>
			(historyStat?.accuracyTrend ?? []).filter(
				(value): value is number => value !== null,
			),
		[historyStat],
	);

	if (screen === "summary" && summary) {
		const accuracy =
			summary.saved?.accuracy ??
			(summary.attempts > 0
				? Math.round((summary.correct / summary.attempts) * 1000) / 10
				: null);
		const marks: Partial<Record<Square, SquareMark>> = {};
		const glyphs: Partial<Record<Square, { color: "w" | "b"; type: BlindfoldPlacement["type"] }>> = {};
		if (summary.diff && summary.placements) {
			for (const piece of summary.diff.correct) {
				marks[piece.square as Square] = "correct";
				glyphs[piece.square as Square] = piece;
			}
			for (const piece of summary.diff.missing) {
				marks[piece.square as Square] = "missing";
				glyphs[piece.square as Square] = piece;
			}
			for (const piece of summary.diff.extra) {
				marks[piece.square as Square] = "extra";
				glyphs[piece.square as Square] = piece;
			}
		}
		return (
			<div className="flex flex-col gap-4">
				<Panel>
					<PanelHeader>{DRILL_META[summary.drill].label} summary</PanelHeader>
					<PanelBody className="flex flex-col gap-4">
						<div className="flex flex-wrap items-end justify-between gap-4">
							<Figure
								value={summary.correct}
								unit="correct"
								label="Score"
								size="l"
								caption={`${summary.attempts} attempts`}
							/>
							<div className="flex flex-col gap-2.5">
								<LeaderRow
									label="Accuracy"
									value={accuracy === null ? "no attempts" : `${accuracy}%`}
								/>
								<LeaderRow label="Time" value={mmss(summary.durationMs)} />
								<LeaderRow
									label="Level"
									value={
										summary.levelState
											? `Level ${summary.levelState.recommendedLevel}`
											: `Level ${summary.level}`
									}
								/>
							</div>
						</div>
						{summary.levelState && summary.levelState.level > summary.level && (
							<p className="text-sm text-ink">
								Level {summary.levelState.level} reached.
							</p>
						)}
						{summary.saving && (
							<p className="flex items-center gap-2 text-xs text-dim">
								<Spinner size="sm" label="Saving result" /> Saving result…
							</p>
						)}
						{summary.saved && (
							<p className="text-xs text-muted">
								Saved. {summary.levelState?.rule}
							</p>
						)}
						{!summary.saving && !summary.saved && summary.saveError && (
							<div className="flex flex-wrap items-center gap-3">
								<Message kind="err">
									Not saved. {summary.saveError}
								</Message>
								<Button size="sm" onClick={retrySave}>
									Retry save
								</Button>
							</div>
						)}
						{summary.attempts === 0 && (
							<p className="text-xs text-dim">
								No attempts were recorded, so nothing was saved.
							</p>
						)}
						<div className="flex flex-wrap gap-2">
							<Button variant="primary" onClick={() => startRun(summary.drill)}>
								Again
							</Button>
							<Button onClick={() => setScreen("picker")}>All drills</Button>
						</div>
					</PanelBody>
				</Panel>
				{summary.diff && summary.fen && (
					<Panel>
						<PanelHeader>Blindfold diff</PanelHeader>
						<PanelBody className="flex flex-col gap-3">
							<BoardMount className="mx-auto w-full max-w-[560px]">
								<VisionBoard
									label="Blindfold result board"
									disabled
									marks={marks}
									glyphs={glyphs}
								/>
							</BoardMount>
							<p className="text-xs leading-relaxed text-muted">
								Filled outline with ink: correct. Dashed outline: missing.
								Close mark: extra. {summary.diff.correct.length} correct,{" "}
								{summary.diff.missing.length} missing, {summary.diff.extra.length}{" "}
								extra of {summary.diff.total} pieces.
							</p>
						</PanelBody>
					</Panel>
				)}
			</div>
		);
	}

	if (screen === "run") {
		return drill === "BLINDFOLD" ? (
			<BlindfoldRun
				key={runKey}
				level={levelFor(drill)}
				onFinish={finishRun}
				onExit={() => setScreen("picker")}
			/>
		) : (
			<DrillRun
				key={runKey}
				drill={drill}
				level={levelFor(drill)}
				mode={mode}
				timedSeconds={timedSeconds}
				rule={ruleFor(drill)}
				onFinish={finishRun}
				onExit={() => setScreen("picker")}
			/>
		);
	}

	return (
		<div className="flex flex-col gap-4">
			<Panel>
				<PanelHeader>Drills</PanelHeader>
				<PanelBody className="px-0 py-0">
					<ul className="divide-y divide-seam">
						{VISION_DRILLS.map((id) => {
							const stat = statFor(id);
							return (
								<li key={id}>
									<button
										type="button"
										onClick={() => startRun(id)}
										aria-label={`Start ${DRILL_META[id].label}`}
										className="flex w-full items-center gap-3 px-5 py-3.5 text-left transition-colors hover:bg-raised/60"
									>
										<span className="min-w-0 flex-1">
											<span className="block text-sm font-medium text-ink">
												{DRILL_META[id].label}
											</span>
											<span className="mt-0.5 block text-xs leading-relaxed text-muted">
												{DRILL_META[id].detail}
											</span>
										</span>
										<span className="shrink-0 text-right">
											<span className="block font-mono text-xs text-ink tabular-nums">
												Level {stat?.levelState.recommendedLevel ?? 1}
											</span>
											<span className="mt-0.5 block font-mono text-[11px] text-dim tabular-nums">
												Best {stat?.bestScore ?? "n/a"}
											</span>
										</span>
										<Icon path={mdiArrowRight} size="1rem" className="shrink-0 text-dim" />
									</button>
								</li>
							);
						})}
					</ul>
				</PanelBody>
			</Panel>

			<Panel>
				<PanelBody className="flex flex-col gap-4">
					<div>
						<p className="mb-1.5 text-sm font-medium text-ink">Mode for the next run</p>
						<Segmented<VisionMode>
							label="Drill mode"
							value={mode}
							onChange={setMode}
							options={[
								{ value: "TIMED", label: "Timed" },
								{ value: "UNTIMED", label: "Untimed" },
								{ value: "ENDLESS", label: "Endless" },
							]}
						/>
					</div>
					{mode === "TIMED" && (
						<div>
							<p className="mb-1.5 text-sm font-medium text-ink">Clock</p>
							<Segmented<30 | 60>
								label="Timed clock"
								value={timedSeconds}
								onChange={setTimedSeconds}
								options={[
									{ value: 30, label: "30 seconds" },
									{ value: 60, label: "60 seconds" },
								]}
							/>
						</div>
					)}
					<p className="text-xs leading-relaxed text-muted">
						{ruleFor(drill)} Levels are decided by the server after each saved
						run. Offline runs still work and say plainly when a result was not
						saved.
					</p>
					{statsError && (
						<Message kind="info">
							Stats could not be read. Levels shown are the starting level until
							the backend answers.
						</Message>
					)}
				</PanelBody>
			</Panel>

			<Panel>
				<PanelBody>
					<div className="mb-3 flex flex-wrap gap-1" role="group" aria-label="History drill">
						{VISION_DRILLS.map((id) => (
							<Button
								key={id}
								size="sm"
								variant={historyDrill === id ? "primary" : "ghost"}
								onClick={() => setHistoryDrill(id)}
							>
								{DRILL_META[id].label}
							</Button>
						))}
					</div>
					<ChartFrame
						title={`${DRILL_META[historyDrill].label} history`}
						caption="The last ten saved runs for this drill."
						empty={
							!historyStat || historyStat.runs === 0
								? "No saved runs for this drill yet. Start a run above and the result lands here."
								: undefined
						}
					>
						{historyStat && historyStat.runs > 0 && (
							<div className="flex flex-col gap-3">
								{historyValues.length > 0 && (
									<Sparkline values={historyValues} label="Accuracy trend" />
								)}
								<div className="flex flex-col gap-2">
									<LeaderRow label="Best score" value={historyStat.bestScore ?? "n/a"} />
									<LeaderRow label="Saved runs" value={historyStat.runs} />
									<LeaderRow
										label="Server level"
										value={`Level ${historyStat.levelState.recommendedLevel}`}
										hint={historyStat.levelState.rule}
									/>
								</div>
							</div>
						)}
					</ChartFrame>
				</PanelBody>
			</Panel>
		</div>
	);
}

function DrillRun({
	drill,
	level,
	mode,
	timedSeconds,
	rule,
	onFinish,
	onExit,
}: {
	drill: VisionDrill;
	level: number;
	mode: VisionMode;
	timedSeconds: number;
	rule: string;
	onFinish: (outcome: RunOutcome) => void;
	onExit: () => void;
}) {
	const settings = levelSettings(drill, level);
	const rngRef = useRef(mulberry32(Date.now() % 2147483647));
	const startedAtRef = useRef(Date.now());
	const [attempts, setAttempts] = useState(0);
	const [correct, setCorrect] = useState(0);
	const [misses, setMisses] = useState(0);
	const [remainingMs, setRemainingMs] = useState(
		mode === "TIMED" ? timedSeconds * 1000 : 0,
	);
	const [announcement, setAnnouncement] = useState("");
	const [squareInput, setSquareInput] = useState("");
	const finishedRef = useRef(false);
	const attemptsRef = useRef(0);
	const correctRef = useRef(0);
	const missesRef = useRef(0);
	const setMissesRef = useRef(0);
	const [setRoundMisses, setSetRoundMisses] = useState(0);

	// Rapid drill state
	const [rapidSquare, setRapidSquare] = useState<Square>(() => randomSquare(rngRef.current));
	const [colourTarget, setColourTarget] = useState(() =>
		generateSquareColourTarget(rngRef.current),
	);
	// Knight state
	const [knight, setKnight] = useState<KnightPuzzle>(() =>
		generateKnightPuzzle(rngRef.current, level),
	);
	const [knightFrom, setKnightFrom] = useState<Square>(knight.from);
	const [knightMoves, setKnightMoves] = useState(0);
	// Set drill state
	const [round, setRound] = useState<SetRound>(() =>
		drill === "DIAGONALS"
			? generateDiagonalRound(rngRef.current)
			: generateAttackRound(rngRef.current),
	);
	const [tapped, setTapped] = useState<Square[]>([]);
	const [roundsDone, setRoundsDone] = useState(0);

	const finish = useCallback(
		(finalAttempts: number, finalCorrect: number, finalMisses: number) => {
			if (finishedRef.current) return;
			finishedRef.current = true;
			void finalMisses;
			onFinish({
				drill,
				level,
				mode,
				attempts: finalAttempts,
				correct: finalCorrect,
				score: finalCorrect,
				durationMs: Date.now() - startedAtRef.current,
			});
		},
		[drill, level, mode, onFinish],
	);

	// Timed countdown.
	useEffect(() => {
		if (mode !== "TIMED") return;
		const deadline = startedAtRef.current + timedSeconds * 1000;
		const timer = setInterval(() => {
			const left = deadline - Date.now();
			setRemainingMs(Math.max(0, left));
			if (left <= 0) {
				clearInterval(timer);
				finish(attemptsRef.current, correctRef.current, missesRef.current);
			}
		}, 250);
		return () => clearInterval(timer);
		// Attempts and correct are read through refs at the deadline.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [mode, timedSeconds]);

	const bump = (hit: boolean) => {
		attemptsRef.current += 1;
		if (hit) correctRef.current += 1;
		else missesRef.current += 1;
		setAttempts(attemptsRef.current);
		setCorrect(correctRef.current);
		setMisses(missesRef.current);
		return { attempts: attemptsRef.current, correct: correctRef.current, misses: missesRef.current };
	};

	const rapidLimit = mode === "UNTIMED" ? settings.rapidTargets : null;

	const pickRapid = (square: Square) => {
		if (drill === "COORDINATES") {
			const hit = square === rapidSquare;
			const next = bump(hit);
			setAnnouncement(`${square} ${hit ? "correct" : "missed"}.`);
			if (mode === "ENDLESS" && next.misses >= 3) {
				finish(next.attempts, next.correct, next.misses);
				return;
			}
			if (rapidLimit !== null && next.attempts >= rapidLimit) {
				finish(next.attempts, next.correct, next.misses);
				return;
			}
			setRapidSquare(randomSquare(rngRef.current));
		} else if (drill === "SQUARE_COLOR") {
			// Colour answers come from the two answer buttons, not the board.
			setAnnouncement("Use the Light or Dark buttons for this drill.");
			void square;
		}
	};

	const answerColour = (answer: "light" | "dark") => {
		const hit = answer === colourTarget.colour;
		const next = bump(hit);
		setAnnouncement(
			`${colourTarget.square} is ${colourTarget.colour}. ${hit ? "Correct" : "Missed"}.`,
		);
		if (mode === "ENDLESS" && next.misses >= 3) {
			finish(next.attempts, next.correct, next.misses);
			return;
		}
		if (rapidLimit !== null && next.attempts >= rapidLimit) {
			finish(next.attempts, next.correct, next.misses);
			return;
		}
		setColourTarget(generateSquareColourTarget(rngRef.current));
	};

	const pickKnight = (square: Square) => {
		if (!knightMovesFrom(knightFrom).includes(square)) {
			setAnnouncement(`${square} is not a knight move from ${knightFrom}.`);
			return;
		}
		const moves = knightMoves + 1;
		setKnightMoves(moves);
		setKnightFrom(square);
		if (square === knight.to) {
			const next = bump(true);
			setAnnouncement(`Reached in ${moves} moves. Shortest was ${knight.shortest}.`);
			if (mode === "UNTIMED" && next.attempts >= 5) {
				finish(next.attempts, next.correct, next.misses);
				return;
			}
			const puzzle = generateKnightPuzzle(rngRef.current, level);
			setKnight(puzzle);
			setKnightFrom(puzzle.from);
			setKnightMoves(0);
		}
	};

	const giveUpKnight = () => {
		const next = bump(false);
		setAnnouncement(`Given up. The shortest path was ${knight.shortest}.`);
		if (mode === "ENDLESS" && next.misses >= 3) {
			finish(next.attempts, next.correct, next.misses);
			return;
		}
		if (mode === "UNTIMED" && next.attempts >= 5) {
			finish(next.attempts, next.correct, next.misses);
			return;
		}
		const puzzle = generateKnightPuzzle(rngRef.current, level);
		setKnight(puzzle);
		setKnightFrom(puzzle.from);
		setKnightMoves(0);
	};

	const toggleSquare = (square: Square) => {
		setTapped((current) =>
			current.includes(square)
				? current.filter((item) => item !== square)
				: [...current, square],
		);
	};

	const submitRound = () => {
		const score = scoreSetRound(round.targets, tapped);
		// Rapid-style accounting in taps keeps backend minimums honest.
		for (let i = 0; i < score.attempts; i++) {
			bump(i < score.correct);
		}
		const nextAttempts = attemptsRef.current;
		const nextCorrect = correctRef.current;
		const nextMisses = missesRef.current;
		const rounds = roundsDone + 1;
		setRoundsDone(rounds);
		setAnnouncement(
			`${score.correct} of ${round.targets.length} squares correct.`,
		);
		setTapped([]);
		const failedRound = !score.exact;
		if (mode === "ENDLESS" && failedRound) {
			// Endless set drills stop after three inexact rounds.
			setMissesRef.current += 1;
			setSetRoundMisses(setMissesRef.current);
			if (setMissesRef.current >= 3) {
				finish(nextAttempts, nextCorrect, nextMisses);
				return;
			}
		}
		if (mode === "UNTIMED" && rounds >= 5) {
			finish(nextAttempts, nextCorrect, nextMisses);
			return;
		}
		setRound(
			drill === "DIAGONALS"
				? generateDiagonalRound(rngRef.current)
				: generateAttackRound(rngRef.current),
		);
	};

	const handleSquare = (square: Square) => {
		if (drill === "COORDINATES") pickRapid(square);
		else if (drill === "KNIGHT_PATH") pickKnight(square);
		else if (drill === "DIAGONALS" || drill === "ATTACK_MAP") toggleSquare(square);
	};

	const submitTypedSquare = (event: React.FormEvent) => {
		event.preventDefault();
		const value = squareInput.trim().toLowerCase();
		if (!/^[a-h][1-8]$/.test(value)) {
			setAnnouncement("Enter a square from a1 to h8.");
			return;
		}
		handleSquare(value as Square);
		setSquareInput("");
	};

	const marks: Partial<Record<Square, SquareMark>> = {};
	let glyphs: Partial<Record<Square, { color: "w" | "b"; type: "p" | "n" | "b" | "r" | "q" | "k" }>> = {};
	let pieceSquare: Square | null = null;
	let targetText = "";
	if (drill === "COORDINATES") {
		targetText = `Find ${rapidSquare}`;
	} else if (drill === "SQUARE_COLOR") {
		targetText = `${colourTarget.square}: light or dark?`;
	} else if (drill === "KNIGHT_PATH") {
		targetText = `${knightFrom} to ${knight.to} in ${knightMoves || 0} moves (shortest ${knight.shortest})`;
		glyphs = { [knightFrom]: { color: "w", type: "n" } };
		pieceSquare = knightFrom;
		marks[knight.to] = "target";
		for (const square of knightMovesFrom(knightFrom)) {
			if (!marks[square]) marks[square] = "tapped";
		}
	} else {
		targetText = `${round.piece.toUpperCase()} on ${round.square}: tap its ${round.targets.length} squares`;
		glyphs = { [round.square]: { color: "w", type: round.piece } };
		pieceSquare = round.square;
		for (const square of tapped) marks[square] = "tapped";
	}

	return (
		<div className="grid gap-6 xl:grid-cols-[minmax(0,720px)_minmax(0,1fr)] xl:items-start">
			<div className="flex flex-col gap-3">
				<BoardMount className="mx-auto w-full max-w-[640px]">
					<VisionBoard
						label={`${DRILL_META[drill].label} board`}
						orientation={settings.orientation}
						showLabels={settings.showLabels}
						onPick={handleSquare}
						marks={marks}
						glyphs={glyphs}
						pieceSquare={pieceSquare}
					/>
				</BoardMount>
				<p className="text-xs text-dim" aria-live="polite">
					{announcement}
				</p>
			</div>

			<div className="flex min-w-0 flex-col gap-4">
				<Panel>
					<PanelHeader
						action={
							<Badge tone="accent">
								Level {level} · {mode.toLowerCase()}
							</Badge>
						}
					>
						{DRILL_META[drill].label}
					</PanelHeader>
					<PanelBody className="flex flex-col gap-4">
						<p className="font-mono text-2xl text-ink tabular-nums" aria-live="polite">
							{targetText}
						</p>
						{mode === "TIMED" && (
							<LeaderRow label="Time left" value={mmss(remainingMs)} />
						)}
						<div className="flex flex-col gap-2.5">
							<LeaderRow label="Correct" value={correct} />
							<LeaderRow label="Attempts" value={attempts} />
							{mode === "ENDLESS" && (
								<LeaderRow
									label="Misses"
									value={`${
										drill === "DIAGONALS" || drill === "ATTACK_MAP"
											? setRoundMisses
											: misses
									} of 3`}
								/>
							)}
						</div>
						{drill === "SQUARE_COLOR" && (
							<div className="flex gap-2">
								<Button variant="secondary" onClick={() => answerColour("light")}>
									Light
								</Button>
								<Button variant="secondary" onClick={() => answerColour("dark")}>
									Dark
								</Button>
							</div>
						)}
						{(drill === "DIAGONALS" || drill === "ATTACK_MAP") && (
							<div className="flex flex-wrap gap-2">
								<Button variant="primary" onClick={submitRound} disabled={tapped.length === 0}>
									Submit set
								</Button>
								<span className="self-center text-xs text-dim">
									{tapped.length} tapped
								</span>
							</div>
						)}
						{drill === "KNIGHT_PATH" && (
							<div>
								<Button size="sm" onClick={giveUpKnight}>
									Give up this route
								</Button>
							</div>
						)}
						<form onSubmit={submitTypedSquare} className="flex items-end gap-2">
							<label className="flex w-32 flex-col gap-1.5">
								<span className="text-xs font-medium text-muted">Square</span>
								<Input
									value={squareInput}
									onChange={(event) => setSquareInput(event.target.value)}
									placeholder="e4"
									aria-label="Type a square and press Enter"
									className="font-mono uppercase"
									maxLength={2}
								/>
							</label>
							<Button type="submit" size="sm">
								Enter square
							</Button>
						</form>
						<p className="text-xs leading-relaxed text-muted">{rule}</p>
						<div className="flex flex-wrap gap-2">
							<Button
								size="sm"
								variant="secondary"
								onClick={() =>
									finish(attemptsRef.current, correctRef.current, missesRef.current)
								}
							>
								Finish run
							</Button>
							<Button size="sm" variant="ghost" onClick={onExit}>
								Leave drill
							</Button>
						</div>
					</PanelBody>
				</Panel>
			</div>
		</div>
	);
}

function BlindfoldRun({
	level,
	onFinish,
	onExit,
}: {
	level: number;
	onFinish: (outcome: RunOutcome) => void;
	onExit: () => void;
}) {
	const [next, setNext] = useState<BlindfoldNext | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [phase, setPhase] = useState<"loading" | "show" | "recall" | "scoring">("loading");
	const [showLeftMs, setShowLeftMs] = useState(0);
	const [placements, setPlacements] = useState<BlindfoldPlacement[]>([]);
	const [selectedTray, setSelectedTray] = useState<string | null>(null);
	const [squareInput, setSquareInput] = useState("");
	const [saveError, setSaveError] = useState<string | null>(null);
	const recallStartRef = useRef<number | null>(null);
	const attemptedRef = useRef(false);

	const load = useCallback(() => {
		setPhase("loading");
		setError(null);
		setSaveError(null);
		visionApi
			.blindfoldNext(level)
			.then((payload) => {
				setNext(payload);
				setShowLeftMs(payload.showMs);
				setPhase("show");
			})
			.catch((err: Error) => {
				setError(err.message);
				setPhase("recall");
			});
	}, [level]);

	useEffect(() => {
		let active = true;
		visionApi
			.blindfoldNext(level)
			.then((payload) => {
				if (!active) return;
				setNext(payload);
				setShowLeftMs(payload.showMs);
				setPhase("show");
			})
			.catch((err: Error) => {
				if (!active) return;
				setError(err.message);
				setPhase("recall");
			});
		return () => {
			active = false;
		};
	}, [level]);

	useEffect(() => {
		if (phase !== "show" || !next) return;
		const deadline = Date.now() + next.showMs;
		const timer = setInterval(() => {
			const left = deadline - Date.now();
			setShowLeftMs(Math.max(0, left));
			if (left <= 0) {
				clearInterval(timer);
				recallStartRef.current = Date.now();
				setPhase("recall");
			}
		}, 200);
		return () => clearInterval(timer);
	}, [phase, next]);

	const targetPieces = useMemo(
		() => (next ? piecesOfFen(next.fen) : []),
		[next],
	);
	const trayCounts = useMemo(() => {
		const counts = new Map<string, number>();
		for (const piece of targetPieces) {
			const key = `${piece.color}${piece.type}`;
			counts.set(key, (counts.get(key) ?? 0) + 1);
		}
		return counts;
	}, [targetPieces]);

	const placedCountFor = (color: "w" | "b", type: BlindfoldPlacement["type"]) =>
		placements.filter((p) => p.color === color && p.type === type).length;

	const placeOn = (square: Square) => {
		if (phase !== "recall") return;
		const existing = placements.find((p) => p.square === square);
		if (existing) {
			setPlacements(placements.filter((p) => p.square !== square));
			return;
		}
		if (!selectedTray) return;
		const color = selectedTray[0] as "w" | "b";
		const type = selectedTray[1] as BlindfoldPlacement["type"];
		if (placedCountFor(color, type) >= (trayCounts.get(selectedTray) ?? 0)) return;
		setPlacements([...placements, { square, color, type }]);
	};

	const submit = useCallback(() => {
		if (!next || attemptedRef.current) return;
		attemptedRef.current = true;
		setPhase("scoring");
		setSaveError(null);
		visionApi
			.blindfoldAttempt({
				token: next.token,
				placements,
				mode: "UNTIMED",
				durationMs: recallStartRef.current
					? Date.now() - recallStartRef.current
					: 0,
			})
			.then(({ result, levelState, diff }) => {
				onFinish({
					drill: "BLINDFOLD",
					level: result.level,
					mode: result.mode,
					attempts: result.attempts,
					correct: result.correct,
					score: result.score,
					durationMs: result.durationMs,
					diff,
					placements,
					fen: next.fen,
					savedResult: result,
					savedLevelState: levelState,
				});
			})
			.catch((err: Error) => {
				attemptedRef.current = false;
				setPhase("recall");
				setSaveError(err.message);
			});
	}, [next, placements, onFinish]);

	const submitTyped = (event: React.FormEvent) => {
		event.preventDefault();
		const value = squareInput.trim().toLowerCase();
		if (!/^[a-h][1-8]$/.test(value)) return;
		placeOn(value as Square);
		setSquareInput("");
	};

	if (phase === "show" && next) {
		const glyphs: Partial<Record<Square, { color: "w" | "b"; type: BlindfoldPlacement["type"] }>> = {};
		for (const piece of targetPieces) glyphs[piece.square as Square] = piece;
		return (
			<div className="flex flex-col gap-3">
				<BoardMount className="mx-auto w-full max-w-[640px]">
					<VisionBoard label="Blindfold position to memorise" glyphs={glyphs} disabled />
				</BoardMount>
				<p className="text-center font-mono text-sm text-ink tabular-nums" aria-live="polite">
					Memorise the position. {Math.ceil(showLeftMs / 1000)}s left · from{" "}
					{next.source}
				</p>
				<Button size="sm" variant="secondary" className="self-center" onClick={() => { recallStartRef.current = Date.now(); setPhase("recall"); }}>
					Start recall now
				</Button>
			</div>
		);
	}

	const glyphs: Partial<Record<Square, { color: "w" | "b"; type: BlindfoldPlacement["type"] }>> = {};
	for (const piece of placements) glyphs[piece.square as Square] = piece;

	return (
		<div className="grid gap-6 xl:grid-cols-[minmax(0,720px)_minmax(0,1fr)] xl:items-start">
			<div className="flex flex-col gap-3">
				<BoardMount className="mx-auto w-full max-w-[640px]">
					<VisionBoard
						label="Blindfold recall board"
						onPick={placeOn}
						glyphs={glyphs}
						disabled={phase !== "recall"}
					/>
				</BoardMount>
				{error && <Message kind="err">{error}</Message>}
				{saveError && (
					<div className="flex flex-wrap items-center gap-2">
						<Message kind="err">Not saved. {saveError}</Message>
						<Button size="sm" onClick={submit}>
							Retry save
						</Button>
					</div>
				)}
			</div>
			<div className="flex min-w-0 flex-col gap-4">
				<Panel>
					<PanelHeader>Blindfold recall</PanelHeader>
					<PanelBody className="flex flex-col gap-4">
						<p className="text-xs leading-relaxed text-muted">
							{next
								? `Rebuild the position from ${next.source}. Pick a piece from the tray, then a square. Click a placed piece to clear it.`
								: "Fetching a position from your analysed games…"}
						</p>
						<div>
							<p className="mb-1.5 text-xs font-medium text-muted">Piece tray</p>
							<div className="flex flex-wrap gap-1.5">
								{[...trayCounts.entries()].map(([key, total]) => {
									const color = key[0] as "w" | "b";
									const type = key[1] as BlindfoldPlacement["type"];
									const remaining = total - placedCountFor(color, type);
									return (
										<button
											key={key}
											type="button"
											aria-pressed={selectedTray === key}
											disabled={remaining <= 0}
											onClick={() => setSelectedTray(key)}
											aria-label={`${color === "w" ? "White" : "Black"} ${type}, ${remaining} left`}
											className={`flex h-11 min-w-11 flex-col items-center justify-center rounded-[var(--radius-control)] border px-1 transition-colors disabled:opacity-40 ${
												selectedTray === key
													? "border-accent bg-raised shadow-[var(--lift-1)]"
													: "border-seam bg-inset hover:border-seam-strong"
											}`}
										>
											<PieceComponent type={type} color={color} />
											<span className="font-mono text-[10px] leading-none text-dim tabular-nums">
												{remaining}
											</span>
										</button>
									);
								})}
							</div>
						</div>
						<form onSubmit={submitTyped} className="flex items-end gap-2">
							<label className="flex w-32 flex-col gap-1.5">
								<span className="text-xs font-medium text-muted">Square</span>
								<Input
									value={squareInput}
									onChange={(event) => setSquareInput(event.target.value)}
									placeholder="e4"
									aria-label="Type a square, then press Enter to place the selected piece"
									className="font-mono uppercase"
									maxLength={2}
								/>
							</label>
							<Button type="submit" size="sm">
								Place
							</Button>
						</form>
						<LeaderRow label="Pieces placed" value={`${placements.length} of ${targetPieces.length}`} />
						<div className="flex flex-wrap gap-2">
							<Button
								variant="primary"
								onClick={submit}
								disabled={!next || phase === "scoring" || phase === "loading"}
							>
								{phase === "scoring" ? "Scoring…" : "Submit recall"}
							</Button>
							<Button size="sm" variant="ghost" onClick={onExit}>
								Leave drill
							</Button>
							{!next && (
								<Button size="sm" onClick={load}>
									Retry position
								</Button>
							)}
						</div>
						<p className="text-[11px] text-dim">
							Levels come from the server rule after each saved run.
						</p>
					</PanelBody>
				</Panel>
			</div>
		</div>
	);
}
