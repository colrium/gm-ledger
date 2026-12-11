"use client";

import React, {
	memo,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import type { ReactNode } from "react";
import Image from "next/image";
import { Chess, type Square } from "chess.js";
import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import { mdiPound } from "@mdi/js";
import type {
	BoardTheme,
	Orientation,
	PieceColor,
	PieceType,
} from "@/app/core/types";
import { STARTING_FEN } from "@/app/core/types";
import { ChessGameContext } from "@/app/core/ChessGameContext";
import { playMoveSound } from "@/app/lib/moveSound";
import { PieceComponent } from "./PieceComponent";
import { PromotionDialog } from "./PromotionDialog";
import "./Chessboard.css";

interface ChessboardProps {
	/**
	 * Controlled view-only FEN (e.g. analysis replay). When provided the board
	 * renders this position, ignores the ChessGameContext, and is not interactive.
	 */
	position?: string;
	/** Board orientation: "w" = white at the bottom (default), "b" = black. */
	orientation?: Orientation;
	theme?: BoardTheme;
	/** Disable interaction (e.g. while the engine is thinking). */
	disabled?: boolean;
	/** Only allow moves for this color; omit to allow both sides. */
	playableColor?: PieceColor;
	showCoordinates?: boolean;
	/** The two squares of the move just played: tinted with the board mark. */
	lastMove?: string[];
	/** Extra tinted squares keyed by notation (e.g. engine suggestions). */
	highlightedSquares?: string[];
	/** Extra classes for squares keyed by notation (e.g. engine suggestions). */
	squareClasses?: Record<string, string>;
	/**
	 * Blunder heat per square, 0..1, from the stored heatmap. Rendered as a
	 * tint under the pieces, so the board shows where errors happen.
	 */
	heat?: Record<string, number>;
	/** Draw the squares only: the heatmap reads as a board, not a position. */
	hidePieces?: boolean;
	onMovePlayed?: (san: string) => void;
	/**
	 * Controlled play: a legal click is reported instead of applied to the
	 * context. Return true when the caller handled it (it owns the position and
	 * legality, e.g. the puzzle solver asking the server). Used with
	 * `position`, which is otherwise view-only.
	 */
	onMoveAttempt?: (from: Square, to: Square) => boolean;
	/** Optional player and game metadata rendered above and below the board. */
	playerDetails?: BoardPlayerDetails;
	/** Optional content overlaid on the board, such as an engine arrow. */
	boardOverlay?: ReactNode;
	/**
	 * Mounted mode (DESIGN.md signature move 4): the board sits on a flat
	 * mounted plate with a 20px mat, coordinates inside the board squares,
	 * and `mountRail` (the eval rail) as the mat left edge. The plate is a
	 * hairline seam edge with no shadow.
	 */
	mounted?: boolean;
	mountRail?: ReactNode;
}

export interface BoardPlayer {
	name: string;
	rating?: number | null;
	avatarUrl?: string | null;
	/** A preformatted clock value, supplied by the game mode when available. */
	clock?: string | null;
	/**
	 * Seconds remaining, when a mode supplies a real clock. Rendered large;
	 * under 10 seconds it takes the danger colour because it reports danger
	 * on the clock, the one non-severity use DESIGN.md allows.
	 */
	clockSeconds?: number | null;
	label?: string | null;
	/** Short, already humanised labels (e.g. puzzle themes) as chips. */
	badges?: string[];
	/** Ring the panel in the accent colour, to mark the player's own side. */
	emphasis?: boolean;
}

export interface BoardGameDetails {
	opening?: string | null;
	playedAt?: string | null;
	timeControl?: string | null;
	result?: string | null;
}

export interface BoardPlayerDetails {
	white: BoardPlayer;
	black: BoardPlayer;
	/** Shared game facts appear beside the player at the bottom of the board. */
	game?: BoardGameDetails;
}

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;
const RANKS = [8, 7, 6, 5, 4, 3, 2, 1] as const;

const PIECE_NAMES: Record<PieceType, string> = {
	p: "pawn",
	n: "knight",
	b: "bishop",
	r: "rook",
	q: "queen",
	k: "king",
};

const PIECE_VALUES: Record<PieceType, number> = {
	p: 1,
	n: 3,
	b: 3,
	r: 5,
	q: 9,
	k: 0,
};

const PIECE_ICON_CLASS: Record<PieceType, string> = {
	p: "icon-pawn",
	n: "icon-knight",
	b: "icon-bishop",
	r: "icon-rook",
	q: "icon-queen",
	k: "icon-king",
};

const STARTING_PIECES: Record<PieceType, number> = {
	p: 8,
	n: 2,
	b: 2,
	r: 2,
	q: 1,
	k: 1,
};

function initials(name: string): string {
	const letters = name
		.trim()
		.split(/\s+/)
		.map((part) => part[0])
		.filter(Boolean)
		.slice(0, 2)
		.join("");
	return letters.toUpperCase() || "?";
}

function gameFacts(details: BoardGameDetails | undefined): string[] {
	if (!details) return [];
	return [
		details.opening?.trim() || null,
		details.timeControl?.trim() || null,
		details.playedAt?.trim() || null,
		details.result?.trim() || null,
	].filter((value): value is string => Boolean(value));
}

function PlayerPanel({
	colour,
	player,
	materialAdvantage,
	captured,
	game,
}: {
	colour: PieceColor;
	player: BoardPlayer;
	materialAdvantage: number;
	captured: PieceType[];
	game?: BoardGameDetails;
}) {
	const facts = gameFacts(game);
	const colourName = colour === "w" ? "White" : "Black";
	const emphasis = player.emphasis ? "board-player-panel--emphasis" : "";
	// Dim token text is illegible on the white player panel in dark theme, so
	// the white side carries the board coordinate tone instead (both themes).
	const dimStyle =
		colour === "w" ? { color: "var(--board-coord)" } : undefined;

	return (
		<section
			className={`mx-auto my-[0.35rem] flex min-h-[3.4rem] w-full max-w-[min(720px,100%)] items-center gap-3 rounded-[var(--radius-tight)] border border-seam bg-raised px-[0.55rem] py-[0.45rem] max-[420px]:gap-[0.45rem] max-[420px]:px-[0.4rem] ${emphasis} ${colour === "w" ? "bg-white! text-black!" : "bg-black! text-white!"}`}
			aria-label={`${colourName} player details`}
		>
			<div className="flex min-w-0 flex-[1_1_9rem] items-center gap-2">
				{player.avatarUrl ? (
					<Image
						src={player.avatarUrl}
						alt={player.label ?? colourName}
						className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-seam-strong bg-inset text-[0.7rem] font-bold text-muted object-cover"
						width={32}
						height={32}
						unoptimized
					/>
				) : (
					<span
						className={`inline-flex size-8 shrink-0 items-center justify-center rounded-full border text-[0.7rem] font-bold ${colour === "w" ? "border-gray-400 bg-gray-300 text-black" : "border-seam-strong bg-gray-600 text-white"}`}
						aria-hidden="true"
					>
						{initials(player.name)}
					</span>
				)}
				<div className="min-w-0 flex-1">
					<div
						className="flex flex-row items-center gap-2"
						aria-hidden="true"
					>
						<span
							className={`truncate text-sm font-medium ${colour === "w" ? "text-black! " : "text-white"}`}
						>
							{player.name}
						</span>
						{typeof player.rating === "number" && (
							<span className="text-[11px] text-dim" style={dimStyle}>
								{`· ${player.rating}`}
							</span>
						)}
						<span className="text-[10px] text-dim" style={dimStyle}>
							{player.label ?? colourName}
						</span>
					</div>

					<div
						className="flex flex-row items-center gap-2"
						aria-hidden="true"
					>
						{captured.length > 0 && (
							<span
								className="inline-flex max-w-[7.5rem] items-center gap-[0.05rem] overflow-hidden"
								aria-label={`Captured ${colour === "w" ? "black" : "white"} pieces`}
							>
								{captured.map((piece, index) => (
									<span
										key={`${piece}-${index}`}
										aria-hidden="true"
										className={`piece-icon default-theme ${PIECE_ICON_CLASS[piece]} board-captured-${colour === "w" ? "b" : "w"} piece-${colour === "w" ? "black" : "white"} text-base leading-none`}
									/>
								))}
							</span>
						)}
						{materialAdvantage > 0 && (
							<span
								className="font-mono text-[11px] text-dim"
								style={dimStyle}
								title="Material advantage"
							>
								+{materialAdvantage} pts
							</span>
						)}
					</div>
				</div>
			</div>

			{player.badges && player.badges.length > 0 && (
				<div
					className="hidden max-w-[40%] flex-wrap items-center gap-[0.2rem] lg:flex"
					role="list"
					aria-label="Themes"
				>
					{player.badges.map((badge) => (
						<span key={badge} role="listitem" className={`px-2 py-0.25 border rounded-full lowercase bg-accent/5 text-[0.625rem] ${colour === "w" ? "text-gray-700 border-gray-200 " : "text-gray-100 border-gray-600 "} `}>
							{badge}
						</span>
					))}
				</div>
			)}

			<div className="flex min-w-0 items-center justify-end gap-[0.35rem]">
				{typeof player.clockSeconds === "number" ? (
					<span
						aria-label={`Clock ${Math.floor(player.clockSeconds / 60)}:${String(
							player.clockSeconds % 60,
						).padStart(2, "0")}`}
						className="border-l border-seam pl-2 font-mono text-xl font-semibold tabular-nums"
						style={{
							color:
								player.clockSeconds < 10
									? "var(--blunder)"
									: "var(--ink)",
						}}
					>
						{Math.floor(player.clockSeconds / 60)}:
						{String(player.clockSeconds % 60).padStart(2, "0")}
					</span>
				) : (
					player.clock && (
						<span className="border-l border-seam pl-[0.35rem] font-mono text-xs font-semibold text-ink">
							{player.clock}
						</span>
					)
				)}
			</div>

			{facts.length > 0 && (
				<p
					style={dimStyle}
					className="m-0 hidden max-w-[42%] min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-right text-[0.7rem] leading-[1.25] text-dim sm:block"
					title={facts.join(" · ")}
				>
					{facts.join(" · ")}
				</p>
			)}
		</section>
	);
}

interface SquareProps {
	notation: Square;
	pieceType: PieceType | null;
	pieceColor: PieceColor | null;
	className: string;
	selected: boolean;
	legalTarget: boolean;
	/** This square holds the king that was just checkmated. */
	checkmated: boolean;
	/** 0..1 error density for this square; 0 draws no tint. */
	heat: number;
	showCoordinates: boolean;
	showRankLabel: boolean;
	showFileLabel: boolean;
	rank: number;
	file: string;
	onSquareClick: (square: Square) => void;
	onClearSelection: () => void;
}

/**
 * A single board square. Memoized so that re-renders (e.g. an engine eval
 * arriving) only touch the two squares that actually changed instead of all 64.
 */
const Square = memo(function Square({
	notation,
	pieceType,
	pieceColor,
	className,
	selected,
	legalTarget,
	checkmated,
	heat,
	showCoordinates,
	showRankLabel,
	showFileLabel,
	rank,
	file,
	onSquareClick,
	onClearSelection,
}: SquareProps) {
	const ariaLabel =
		pieceType && pieceColor
			? `${pieceColor === "w" ? "White" : "Black"} ${PIECE_NAMES[pieceType]} on ${notation}${
					selected ? ", selected" : ""
				}${checkmated ? ", checkmated" : ""}`
			: notation;
	// Voice control users say the visible coordinate, so the accessible name
	// starts with whatever label the square paints (axe label-in-name).
	const visibleLabel = `${showRankLabel ? rank : ""}${showFileLabel ? file : ""}`;
	const fullLabel = visibleLabel ? `${visibleLabel} ${ariaLabel}` : ariaLabel;

	return (
		<div
			className={className}
			onClick={() => onSquareClick(notation)}
			data-square={notation}
			role="button"
			tabIndex={0}
			aria-label={heat > 0 ? `${fullLabel}, error square` : fullLabel}
			onKeyDown={(e) => {
				if (e.key === "Enter" || e.key === " ") {
					e.preventDefault();
					onSquareClick(notation);
					return;
				}
				if (e.key === "Escape") {
					onClearSelection();
					return;
				}
				// Arrow-key square navigation (grid-aware via data attrs).
				const deltas: Record<string, [number, number]> = {
					ArrowUp: [0, 1],
					ArrowDown: [0, -1],
					ArrowLeft: [-1, 0],
					ArrowRight: [1, 0],
				};
				const delta = deltas[e.key];
				if (!delta) return;
				e.preventDefault();
				const fileIdx = FILES.indexOf(notation[0] as "a") + delta[0];
				const targetRank = Number(notation[1]) + delta[1];
				if (
					fileIdx < 0 ||
					fileIdx > 7 ||
					targetRank < 1 ||
					targetRank > 8
				)
					return;
				document
					.querySelector<HTMLDivElement>(
						`[data-square="${FILES[fileIdx]}${targetRank}"]`,
					)
					?.focus();
			}}
		>
			{heat > 0 && (
				<span
					className="square-heat-layer"
					aria-hidden="true"
					style={{ "--heat": heat } as React.CSSProperties}
				/>
			)}
			{legalTarget && !pieceType && <div className="legal-move-dot" />}
			{legalTarget && pieceType && <div className="legal-move-capture" />}
			{pieceType && pieceColor && (
				<PieceComponent
					type={pieceType}
					color={pieceColor}
					fallen={checkmated}
				/>
			)}
			{checkmated && (
				<span className="square-mate-mark" aria-hidden="true">
					<Icon path={mdiPound} size="1em" className="shrink-0" />
				</span>
			)}
			{showCoordinates && (
				<>
					{showRankLabel && (
						<div aria-hidden="true" className="pointer-events-none absolute left-[0.4cqw] top-[0.35cqw] font-mono text-[1.35cqw] font-semibold leading-none tracking-[0.02em] text-board-coord">
							{rank}
						</div>
					)}
					{showFileLabel && (
						<div aria-hidden="true" className="pointer-events-none absolute bottom-[0.35cqw] right-[0.4cqw] font-mono text-[1.35cqw] font-semibold leading-none tracking-[0.02em] text-board-coord">
							{file}
						</div>
					)}
				</>
			)}
		</div>
	);
});

export function Chessboard({
	position,
	orientation = "w",
	theme = "tournament",
	disabled = false,
	playableColor,
	showCoordinates = true,
	lastMove = [],
	highlightedSquares = [],
	squareClasses = {},
	heat = {},
	hidePieces = false,
	onMovePlayed,
	onMoveAttempt,
	playerDetails,
	boardOverlay,
	mounted = false,
	mountRail,
}: ChessboardProps) {
	const ctx = useContext(ChessGameContext);
	const fen = position ?? ctx?.fen ?? STARTING_FEN;
	const pendingPromotion =
		position === undefined ? ctx?.pendingPromotion : undefined;
	const completePromotion =
		position === undefined ? ctx?.completePromotion : undefined;
	const cancelPromotion =
		position === undefined ? ctx?.cancelPromotion : undefined;
	const makeMove = position === undefined ? ctx?.makeMove : undefined;
	const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
	const [legalTargets, setLegalTargets] = useState<
		{ to: Square; capture: boolean }[]
	>([]);

	// Lightweight position reader for rendering (rules stay in chess.js).
	// One parse of the FEN answers the grid, the check ring and the mate mark;
	// a second `new Chess(fen)` for the check would read the same position twice.
	const boardState = useMemo(() => {
		const chess = new Chess(fen);
		const board = chess.board();
		let checkedKing: Square | null = null;
		if (chess.inCheck()) {
			for (const row of board) {
				for (const sq of row) {
					// Both kings share the `k` code, so match the side to move.
					if (sq?.type === "k" && sq.color === chess.turn()) {
						checkedKing = sq.square;
					}
				}
			}
		}
		return {
			board,
			checkedKing,
			// The side to move is the side that is mated.
			checkmatedKing: chess.isCheckmate() ? checkedKing : null,
		};
	}, [fen]);
	const board = boardState.board;
	const checkedKing = boardState.checkedKing;
	const checkmatedKing = boardState.checkmatedKing;

	const material = useMemo(() => {
		const points: Record<PieceColor, number> = { w: 0, b: 0 };
		const present: Record<PieceColor, Record<PieceType, number>> = {
			w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
			b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
		};
		for (const row of board) {
			for (const piece of row) {
				if (!piece) continue;
				points[piece.color] += PIECE_VALUES[piece.type];
				present[piece.color][piece.type]++;
			}
		}
		const captured = (colour: PieceColor): PieceType[] => {
			const opponent: PieceColor = colour === "w" ? "b" : "w";
			return (Object.keys(STARTING_PIECES) as PieceType[]).flatMap(
				(type) =>
					Array.from(
						{
							length: Math.max(
								0,
								STARTING_PIECES[type] - present[opponent][type],
							),
						},
						() => type,
					),
			);
		};
		return {
			w: {
				advantage: points.w - points.b,
				captured: captured("w"),
			},
			b: {
				advantage: points.b - points.w,
				captured: captured("b"),
			},
		};
	}, [board]);

	const lastMoveSet = useMemo(() => new Set(lastMove), [lastMove]);

	const rankOrder = orientation === "w" ? RANKS : [...RANKS].reverse();
	const fileOrder = orientation === "w" ? FILES : [...FILES].reverse();

	const squareNotation = (file: string, rank: number): Square =>
		`${file}${rank}` as Square;

	const handleSquareClick = useCallback(
		(square: Square) => {
			if (disabled || pendingPromotion) return;
			// View-only unless the caller asked for controlled play.
			if (position !== undefined && !onMoveAttempt) return;

			// Complete a move if a piece is selected and the target is legal.
			if (selectedSquare) {
				const target = legalTargets.find((m) => m.to === square);
				if (target) {
					if (onMoveAttempt) {
						if (onMoveAttempt(selectedSquare, square)) {
							setSelectedSquare(null);
							setLegalTargets([]);
						}
						return;
					}
					const move = makeMove?.(selectedSquare, square);
					if (move) {
						setSelectedSquare(null);
						setLegalTargets([]);
						onMovePlayed?.(move.san);
					}
					return;
				}
			}

			// (Re)select a piece of the side allowed to move.
			const chess = new Chess(fen);
			const turn = chess.turn();
			if (playableColor && turn !== playableColor) return;
			if (chess.isGameOver()) return;

			const piece = chess.get(square);
			if (piece && piece.color === turn) {
				setSelectedSquare((curr) => {
					if (curr === square) {
						setLegalTargets([]);
						return null;
					}
					return square;
				});
				if (selectedSquare === square) return;

				const moves = chess.moves({ square, verbose: true }) as Array<{
					to: Square;
					captured?: string;
				}>;
				setLegalTargets(
					moves.map((m) => ({
						to: m.to,
						capture: Boolean(m.captured),
					})),
				);
			} else {
				if (selectedSquare && position === undefined) {
					playMoveSound("illegal_move");
				}
				setSelectedSquare(null);
				setLegalTargets([]);
			}
		},
		[
			disabled,
			fen,
			legalTargets,
			makeMove,
			onMoveAttempt,
			onMovePlayed,
			playableColor,
			pendingPromotion,
			position,
			selectedSquare,
		],
	); // The click handler is read through a ref so the 64 square elements below
	// stay referentially stable and can be memoized. The ref is synced in an
	// effect (never during render) to keep the callback always current.
	const clickRef = useRef(handleSquareClick);
	useEffect(() => {
		clickRef.current = handleSquareClick;
	}, [handleSquareClick]);
	const handleClick = useCallback(
		(square: Square) => clickRef.current(square),
		[],
	);

	const clearSelection = useCallback(() => {
		setSelectedSquare(null);
		setLegalTargets([]);
	}, []);

	const legalTargetSet = useMemo(
		() => new Set<string>(legalTargets.map((m) => m.to)),
		[legalTargets],
	);

	const grid = useMemo(
		() =>
			rankOrder.map((rank) => (
				<div key={rank} className="grid grid-cols-[repeat(8,1fr)]">
					{fileOrder.map((file) => {
						const notation = squareNotation(file, rank);
						const piece = board[8 - rank][FILES.indexOf(file)];
						const isDark = (FILES.indexOf(file) + rank) % 2 === 0;
						const isLegalTarget = legalTargetSet.has(notation);

						const classes = [
							"chessboard-square",
							"relative flex h-full w-full cursor-pointer select-none items-center justify-center transition-[background-color,box-shadow] duration-[var(--step-duration)] ease-[var(--ease-step)]",
							isDark ? "bg-board-dark" : "bg-board-light",
							selectedSquare === notation && "square-selected",
							lastMoveSet.has(notation) && "square-last-move",
							checkedKing === notation && "square-in-check",
							checkmatedKing === notation && "square-checkmated",
							highlightedSquares.includes(notation) &&
								"square-highlighted",
							squareClasses[notation],
						]
							.filter(Boolean)
							.join(" ");

						return (
							<Square
								key={notation}
								notation={notation}
								pieceType={hidePieces ? null : (piece?.type ?? null)}
								pieceColor={hidePieces ? null : (piece?.color ?? null)}
								className={classes}
								selected={selectedSquare === notation}
								legalTarget={isLegalTarget}
								checkmated={checkmatedKing === notation}
								heat={heat[notation] ?? 0}
								showCoordinates={showCoordinates}
								showRankLabel={
									showCoordinates && file === fileOrder[0]
								}
								showFileLabel={
									showCoordinates &&
									rank === (orientation === "w" ? 1 : 8)
								}
								rank={rank}
								file={file}
								onSquareClick={handleClick}
								onClearSelection={clearSelection}
							/>
						);
					})}
				</div>
			)),
		[
			board,
			checkedKing,
			checkmatedKing,
			clearSelection,
			fileOrder,
			handleClick,
			heat,
			hidePieces,
			highlightedSquares,
			lastMoveSet,
			legalTargetSet,
			orientation,
			rankOrder,
			selectedSquare,
			showCoordinates,
			squareClasses,
		],
	);

	const topColour: PieceColor = orientation === "w" ? "b" : "w";
	const bottomColour: PieceColor = orientation;
	const playerFor = (colour: PieceColor) =>
		colour === "w" ? playerDetails?.white : playerDetails?.black;

	return (
		<div
			data-testid={mounted ? "board-mount" : undefined}
			className={
				mounted
					? "plate w-full rounded-[var(--radius-surface)] border-seam-strong p-5"
					: "w-full"
			}
		>
			{playerDetails && playerFor(topColour) && (
				<PlayerPanel
					colour={topColour}
					player={playerFor(topColour)!}
					materialAdvantage={material[topColour].advantage}
					captured={material[topColour].captured}
				/>
			)}
			<div
				className={`w-full max-w-full ${mounted ? "flex gap-3" : ""}`}
			>
				{mounted && mountRail}
				<div
					className={`relative mx-auto min-w-0 w-full max-w-[min(720px,100%)] ${
						mounted ? "flex-1" : ""
					}`}
				>
					<div
						className={`chessboard @container relative grid aspect-square w-full grid-rows-[repeat(8,1fr)] overflow-hidden border border-seam-strong orientation-${orientation} theme-${theme}`}
					>
						{grid}
						{boardOverlay}
					</div>
				</div>
				{pendingPromotion && completePromotion && cancelPromotion && (
					<PromotionDialog
						color={orientation === "w" ? "w" : "b"}
						onSelect={completePromotion}
						onCancel={cancelPromotion}
					/>
				)}
			</div>
			{playerDetails && playerFor(bottomColour) && (
				<PlayerPanel
					colour={bottomColour}
					player={playerFor(bottomColour)!}
					materialAdvantage={material[bottomColour].advantage}
					captured={material[bottomColour].captured}
					game={playerDetails.game}
				/>
			)}
		</div>
	);
}

export default Chessboard;
