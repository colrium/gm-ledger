"use client";

import { Chess } from "chess.js";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import { mdiCheck } from "@mdi/js";
import {
	Chessboard,
	type BoardPlayerDetails,
} from "@/app/components/Chessboard/Chessboard";
import { EvalBar } from "./EvalBar";
import { BestMoveArrow } from "./BestMoveArrow";
import { GameAnalysisPanel } from "./GameAnalysisPanel";
import { GameDetailsPanel } from "./GameDetailsPanel";
import { MoveBadge, verdictSeverity } from "./MoveBadge";
import { MoveNav } from "./MoveNav";
import { PgnImport } from "./PgnImport";
import { useAnalysisStore } from "@/app/store/analysisStore";
import { usePositionAnalysis } from "@/app/hooks/usePositionAnalysis";
import { useBackendHealth } from "@/app/hooks/useBackendHealth";
import { plyLoss } from "@/app/lib/evalMath";
import {
	SAMPLE_GAME_META,
	SAMPLE_GOALS,
	SAMPLE_PATTERNS,
} from "@/app/lib/sampleData";
import {
	SEVERITY_LABEL,
	SEVERITY_TEXT_CLASS,
	SEVERITY_VAR,
	classifyLoss,
	isError,
	type Severity,
} from "@/app/lib/severity";
import {
	Badge,
	ChartFrame,
	Panel,
	PanelBody,
	PanelHeader,
	SampleNotice,
	SectionLabel,
	SeveritySpine,
	type Severity as SpineSeverity,
	Spinner,
	Tabs,
} from "@/app/components/ui";

// The eval graph is only meaningful once a game is loaded, so it stays out of
// the initial bundle and streams in behind its own placeholder.
const EvalGraph = dynamic(
	() => import("./EvalGraph").then((m) => m.EvalGraph),
	{
		ssr: false,
		loading: () => (
			<div className="flex h-26 items-center justify-center rounded-[var(--radius-tight)] border border-dashed border-seam">
				<Spinner size="sm" label="Loading eval graph" />
			</div>
		),
	},
);

/** White-centric pawns, formatted the way an engine line reads them. */
function formatPawns(value: number | undefined): string {
	if (value === undefined) return "Not available";
	return `${value > 0 ? "+" : ""}${value.toFixed(2)}`;
}

/** The same evaluation in centipawns, spelled out beside the pawns. */
function formatCentipawns(value: number | undefined): string {
	if (value === undefined) return "";
	const cp = Math.round(value * 100);
	return `${cp > 0 ? "+" : cp < 0 ? "−" : ""}${Math.abs(cp)} centipawns`;
}

function formatPlayedAt(value: string | null | undefined): string | null {
	if (!value) return null;
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return null;
	return date.toLocaleDateString(undefined, {
		month: "short",
		day: "numeric",
		year: "numeric",
	});
}

export function AnalysisWorkspace() {
	const {
		moves,
		currentPly,
		fenAtPly,
		evals,
		orientation,
		goToPly,
		next,
		prev,
		first,
		last,
		flipOrientation,
		isSample,
		gameDetails,
	} = useAnalysisStore();
	const [tab, setTab] = useState("moves");

	// Keyboard stepping lives here, not in MoveNav, so the shortcuts keep
	// working whichever index tab is showing (M55).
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
	const {
		evalAfter,
		evalBefore,
		bestMoveForCurrent,
		lossForCurrentMove,
		analyzing,
	} = usePositionAnalysis();
	const health = useBackendHealth();

	const graphPoints = useMemo(
		() =>
			moves.map((san, i) => {
				const loss = plyLoss(evals, i + 1);
				return {
					ply: i + 1,
					san,
					evalPawns:
						evals[i + 1]?.evalPawns ?? evals[i]?.evalPawns ?? 0,
					...(loss !== null ? { severity: classifyLoss(loss) } : {}),
				};
			}),
		[moves, evals],
	);

	const currentSan = currentPly > 0 ? moves[currentPly - 1] : null;
	const storedClassification = evals[currentPly]?.classification;
	// A stored verdict is a server fact (context-aware, with a runner-up); the
	// centipawn bucket is only the fallback for a live evaluation.
	const severity =
		currentPly > 0
			? storedClassification && storedClassification in SEVERITY_LABEL
				? (storedClassification as Severity)
				: classifyLoss(lossForCurrentMove)
			: null;
	const badgeSeverity = verdictSeverity(storedClassification);
	const currentExplanation = evals[currentPly]?.explanation;
	const boardPlayers = useMemo<BoardPlayerDetails>(() => {
		if (!gameDetails) {
			return {
				white: { name: SAMPLE_GAME_META.white, label: "White" },
				black: { name: SAMPLE_GAME_META.black, label: "Black" },
				game: {
					opening: SAMPLE_GAME_META.opening,
					playedAt: SAMPLE_GAME_META.detail,
				},
			};
		}
		const timeControl = [
			gameDetails.timeControl,
			gameDetails.timeClass?.toLowerCase(),
		]
			.filter(Boolean)
			.join(" · ");
		return {
			white: {
				name: gameDetails.whiteUsername?.trim() || "White player",
				rating: gameDetails.whiteRating,
				label: gameDetails.account?.username === gameDetails.whiteUsername ? "You" : "White",
			},
			black: {
				name: gameDetails.blackUsername?.trim() || "Black player",
				rating: gameDetails.blackRating,
				label: gameDetails.account?.username === gameDetails.blackUsername ? "You" : "Black",
			},
			game: {
				opening: gameDetails.openingName,
				playedAt: formatPlayedAt(gameDetails.playedAt),
				timeControl: timeControl || null,
				result: gameDetails.result ?? null,
			},
		};
	}, [gameDetails]);

	/**
	 * Only the analysed move rows carry a classification. A key moment is an
	 * inaccuracy, mistake or blunder with the engine's stored note, so the list
	 * can be read without stepping through every quiet move.
	 */
	const keyMoments = useMemo(() => {
		const out: {
			ply: number;
			san: string;
			severity: Severity;
			explanation: string;
		}[] = [];
		moves.forEach((san, index) => {
			const evaluated = evals[index + 1];
			const label = evaluated?.classification as Severity | undefined;
			if (!evaluated?.explanation || !label || !isError(label)) return;
			out.push({
				ply: index + 1,
				san,
				severity: label,
				explanation: evaluated.explanation,
			});
		});
		return out;
	}, [moves, evals]);

	/** Squares of the move that produced the position on screen. */
	const lastMove = useMemo(() => {
		if (currentPly === 0) return [];
		try {
			const chess = new Chess();
			for (let i = 0; i < currentPly - 1; i++) chess.move(moves[i]);
			const move = chess.move(moves[currentPly - 1]);
			return move ? [move.from, move.to] : [];
		} catch {
			return [];
		}
	}, [moves, currentPly]);

	/**
	 * SAN for the engine's suggestion. chess.js resolves the notation for us on
	 * a throwaway instance of the position the arrow compares against: the
	 * position the move on screen was played from.
	 */
	const bestMoveSan = useMemo(() => {
		if (!bestMoveForCurrent) return null;
		try {
			const chess = new Chess();
			const basePly = Math.max(0, currentPly - 1);
			for (let i = 0; i < basePly; i++) chess.move(moves[i]);
			const move = chess.move({
				from: bestMoveForCurrent.slice(0, 2),
				to: bestMoveForCurrent.slice(2, 4),
				promotion: bestMoveForCurrent.slice(4, 5) || "q",
			});
			return move?.san ?? null;
		} catch {
			return null;
		}
	}, [bestMoveForCurrent, currentPly, moves]);

	/**
	 * The engine's principal variation at the shown position, in SAN. Stored
	 * analysis carries it per ply; it is replayed through chess.js here so the
	 * line reads like chess, not like UCI.
	 */
	const engineLine = useMemo(() => {
		const pv = evals[currentPly]?.pv;
		if (!pv) return null;
		try {
			const chess = new Chess(fenAtPly);
			const sans: string[] = [];
			for (const uci of pv.split(" ").slice(0, 6)) {
				if (uci.length < 4) break;
				const move = chess.move({
					from: uci.slice(0, 2),
					to: uci.slice(2, 4),
					promotion: uci.slice(4, 5) || "q",
				});
				if (!move) break;
				sans.push(move.san);
			}
			return sans.length > 0 ? sans.join(" ") : null;
		} catch {
			return null;
		}
	}, [evals, currentPly, fenAtPly]);

	/**
	 * The arrow is an alternative to the move on screen. Once the played move is
	 * the engine's own pick, or it lost nothing, there is nothing better to
	 * point at, so the arrow is withheld instead of drawing the same move twice.
	 */
	const showBestMove =
		currentPly === 0
			? Boolean(bestMoveForCurrent)
			: Boolean(
					bestMoveForCurrent &&
						bestMoveSan !== currentSan &&
						lossForCurrentMove > 0,
				);

	const moveLabel = currentSan
		? `${Math.ceil(currentPly / 2)}${currentPly % 2 === 1 ? "." : "…"} ${currentSan}`
		: "Starting position";

	return (
		<div
			className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,1fr)] lg:items-start"
			style={{ viewTransitionName: "analyze-stage" } as React.CSSProperties}
		>
			{/* Board stage. The board always gets the width; the rail sits flush
			    against it and drops above it on narrow screens. */}
			<div className="flex w-full min-w-0 flex-col gap-3 lg:sticky lg:top-20">
				{/* Horizontal eval strip above the mount on narrow screens; the
				    vertical rail forms the mount edge from lg up. */}
				<EvalBar evalPawns={evalAfter} className="lg:hidden" />
				<Chessboard
					position={fenAtPly}
					orientation={orientation}
					lastMove={lastMove}
					showCoordinates
					mounted
					mountRail={
						<EvalBar evalPawns={evalAfter} className="hidden lg:block" />
					}
					playerDetails={boardPlayers}
					boardOverlay={
						<>
							<BestMoveArrow
								bestMoveUci={showBestMove ? bestMoveForCurrent : null}
								orientation={orientation}
								bestMoveSan={bestMoveSan}
							/>
							{badgeSeverity && lastMove[1] && (
								<MoveBadge
									square={lastMove[1]}
									severity={badgeSeverity}
									san={currentSan}
									orientation={orientation}
								/>
							)}
						</>
					}
				/>

				<Panel>
					<PanelBody>
						<ChartFrame
							title="Evaluation"
							unit="pawns for white"
							readout={
								moves.length > 0
									? `${moveLabel} · ${formatPawns(evalAfter)}`
									: undefined
							}
							caption={
								moves.length > 0
									? "Ticks on the baseline mark mistakes and blunders. Click a tick or a point to jump."
									: undefined
							}
						>
							<EvalGraph
								points={graphPoints}
								currentPly={Math.max(0, currentPly - 1)}
								onSelectPly={goToPly}
							/>
						</ChartFrame>
					</PanelBody>
				</Panel>

				{/* What the reviewed game feeds: the patterns behind it and the goals
			    they become. Below the board, never competing with it. */}
				{isSample && (
					<div className="mt-6 grid grid-cols-1 gap-4 border-t border-seam pt-6 lg:grid-cols-2">
						<Panel>
							<PanelHeader
								action={<Badge tone="inaccuracy">Sample</Badge>}
							>
								Patterns
							</PanelHeader>
							<PanelBody className="px-0 py-0">
								<ul className="divide-y divide-seam">
									{SAMPLE_PATTERNS.map((pattern) => (
										<li
											key={pattern.id}
											className="px-4 py-3"
										>
											<div className="flex items-start gap-2">
												<span
													aria-hidden="true"
													className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
													style={{
														background:
															SEVERITY_VAR[
																pattern.severity ===
																"high"
																	? "BLUNDER"
																	: pattern.severity ===
																		  "medium"
																		? "MISTAKE"
																		: "BEST"
															],
													}}
												/>
												<div className="min-w-0">
													<p className="text-sm font-medium text-ink">
														{pattern.title}
													</p>
													<p className="mt-0.5 text-xs text-muted">
														{pattern.detail}
													</p>
												</div>
											</div>
										</li>
									))}
								</ul>
							</PanelBody>
						</Panel>

						<Panel>
							<PanelHeader
								action={
									<Link href="/progress">
										<span className="text-xs font-medium text-accent hover:underline">
											All goals
										</span>
									</Link>
								}
							>
								Coaching goals
							</PanelHeader>
							<PanelBody className="px-0 py-0">
								<ul className="divide-y divide-seam">
									{SAMPLE_GOALS.map((goal) => (
										<li
											key={goal.id}
											className="flex items-start gap-2.5 px-4 py-3"
										>
											<Icon
												path={mdiCheck}
												size="0.875rem"
												className="mt-0.5 shrink-0 text-dim"
											/>
											<div className="min-w-0">
												<p className="text-sm text-ink">
													{goal.title}
												</p>
												<p className="mt-0.5 text-xs text-muted">
													{goal.detail}
												</p>
											</div>
										</li>
									))}
								</ul>
							</PanelBody>
						</Panel>
					</div>
				)}
			</div>

			{/* Panel column: the answer to "what happened here", then the means. */}
			<div className="flex min-w-0 flex-col gap-4">
				<Panel>
					<PanelHeader
						action={
							analyzing ? (
								<span className="flex items-center gap-1.5 text-[11px] text-dim">
									<Spinner
										size="sm"
										label="Engine thinking"
									/>
									thinking
								</span>
							) : health === "offline" ? (
								<span className="text-[11px] text-inaccuracy">
									engine offline
								</span>
							) : null
						}
					>
						Review
					</PanelHeader>
					<PanelBody>
						<Tabs
							activeId={tab}
							onChange={setTab}
							tabs={[
								{
									id: "moves",
									label: "Moves",
									content: <MoveNav />,
								},
								{
									id: "engine",
									label: "Engine",
									content: (
										<div className="flex flex-col gap-4">
						{isSample && (
							<SampleNotice>{SAMPLE_GAME_META.note}</SampleNotice>
						)}
						{currentSan && severity ? (
							<>
								<div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
									<p className="font-mono text-sm font-semibold text-ink">
										{moveLabel}
									</p>
									<p
										className={`font-mono text-xs font-semibold ${SEVERITY_TEXT_CLASS[severity]}`}
									>
										{SEVERITY_LABEL[severity]}
										<span className="ml-1.5 font-normal text-dim">
											−{lossForCurrentMove} centipawns
										</span>
									</p>
								</div>

								<dl className="divide-y divide-seam border-y border-seam">
									{(
										[
											[
												"Before",
												evalBefore === undefined
													? formatPawns(evalBefore)
													: `${formatPawns(evalBefore)} (${formatCentipawns(evalBefore)})`,
												"text-muted",
											],
											[
												"After",
												evalAfter === undefined
													? formatPawns(evalAfter)
													: `${formatPawns(evalAfter)} (${formatCentipawns(evalAfter)})`,
												"text-muted",
											],
										] as const
									).map(([label, value, tone]) => (
										<div
											key={label}
											className="flex items-center justify-between py-1.5"
										>
											<dt className="text-xs text-dim">
												{label}
											</dt>
											<dd
												className={`font-mono text-xs ${tone}`}
											>
												{value}
											</dd>
										</div>
									))}
									{bestMoveSan && (
										<div className="flex items-center justify-between gap-3 py-1.5">
											<dt className="text-xs text-dim">
												Engine picked
											</dt>
											<dd className="flex items-center gap-2 font-mono text-xs font-semibold text-best">
												{bestMoveSan}
												<span className="font-sans text-[10px] font-normal text-dim">
													drawn on the board
												</span>
											</dd>
										</div>
									)}
									{engineLine && (
										<div className="flex items-start justify-between gap-3 py-1.5">
											<dt className="shrink-0 text-xs text-dim">
												Engine line
											</dt>
											<dd className="max-w-[70%] text-right font-mono text-[11px] leading-relaxed text-muted">
												{engineLine}
											</dd>
										</div>
									)}
								</dl>
								{currentExplanation && (
									<div className="rounded-[var(--radius-tight)] border border-seam bg-inset p-3">
										<p className="text-[10px] font-semibold tracking-[0.06em] text-dim uppercase">
											Engine note
										</p>
										<p className="mt-1 text-xs leading-relaxed text-muted">
											{currentExplanation}
										</p>
									</div>
								)}
							</>
						) : (
							<p className="text-sm text-muted">
								{moves.length === 0
									? "Load a game to start the review: paste PGN below, or open one from your library."
									: "Starting position. Step forward to review each move."}
							</p>
						)}

										</div>
									),
								},
								{
									id: "notes",
									label: "Notes",
									content: (
										<div className="flex flex-col gap-4">
											{keyMoments.length > 0 ? (
												<div>
													<SectionLabel className="mb-1">
														Key moments
													</SectionLabel>
													<SeveritySpine
														entries={keyMoments.map(
															(moment) => ({
																key: String(moment.ply),
																severity: moment.severity.toLowerCase() as SpineSeverity,
																content: (
																	<button
																		type="button"
																		onClick={() =>
																			goToPly(moment.ply)
																		}
																		className="w-full text-left"
																	>
																		<span className="flex items-baseline justify-between gap-2">
																			<span className="font-mono text-xs text-ink">
																				{Math.ceil(
																					moment.ply / 2,
																				)}
																				{moment.ply % 2 === 1
																					? "."
																					: "…"}{" "}
																				{moment.san}
																			</span>
																			<span
																				className={`text-[10px] font-semibold uppercase ${SEVERITY_TEXT_CLASS[moment.severity]}`}
																			>
																				{
																					SEVERITY_LABEL[
																						moment.severity
																					]
																				}
																			</span>
																		</span>
																		<span className="mt-1 block text-[11px] leading-relaxed text-muted">
																			{
																				moment.explanation
																			}
																		</span>
																	</button>
																),
															}),
														)}
													/>
												</div>
											) : (
												<p className="text-sm text-muted">
													No key moments are stored for this
													game yet. A moment appears here when
													an analysed move is an inaccuracy,
													mistake or blunder with an engine
													note.
												</p>
											)}
											<div>
												<SectionLabel className="mb-2">
													Source
												</SectionLabel>
												<PgnImport />
											</div>
										</div>
									),
								},
							]}
						/>
					</PanelBody>
				</Panel>

				<GameAnalysisPanel />
				<GameDetailsPanel game={gameDetails} isSample={isSample} />
			</div>
		</div>
	);
}

export default AnalysisWorkspace;
