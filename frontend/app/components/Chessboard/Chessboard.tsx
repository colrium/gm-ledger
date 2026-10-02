"use client";

import React, { useCallback, useContext, useMemo, useState } from "react";
import { Chess, type Square } from "chess.js";
import type { BoardTheme, Orientation, PieceColor } from "@/app/core/types";
import { STARTING_FEN } from "@/app/core/types";
import { ChessGameContext } from "@/app/core/ChessGameContext";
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
	highlightedSquares?: string[];
	/** Extra classes for squares keyed by notation (e.g. engine suggestions). */
	squareClasses?: Record<string, string>;
	onMovePlayed?: (san: string) => void;
}

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;
const RANKS = [8, 7, 6, 5, 4, 3, 2, 1] as const;

export function Chessboard({
	position,
	orientation = "w",
	theme = "tournament",
	disabled = false,
	playableColor,
	showCoordinates = true,
	highlightedSquares = [],
	squareClasses = {},
	onMovePlayed,
}: ChessboardProps) {
	const ctx = useContext(ChessGameContext);
	const fen = position ?? ctx?.fen ?? STARTING_FEN;
	const pendingPromotion = position === undefined ? ctx?.pendingPromotion : undefined;
	const completePromotion = position === undefined ? ctx?.completePromotion : undefined;
	const cancelPromotion = position === undefined ? ctx?.cancelPromotion : undefined;
	const makeMove = position === undefined ? ctx?.makeMove : undefined;
	const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
	const [legalTargets, setLegalTargets] = useState<
		{ to: Square; capture: boolean }[]
	>([]);

	// Lightweight position reader for rendering (rules stay in chess.js).
	const board = useMemo(() => {
		const chess = new Chess(fen);
		return chess.board();
	}, [fen]);

	const rankOrder = orientation === "w" ? RANKS : [...RANKS].reverse();
	const fileOrder = orientation === "w" ? FILES : [...FILES].reverse();

	const squareNotation = (file: string, rank: number): Square =>
		`${file}${rank}` as Square;

	const handleSquareClick = useCallback(			(square: Square) => {
				if (disabled || position !== undefined || pendingPromotion) return;

				// Complete a move if a piece is selected and the target is legal.
				if (selectedSquare) {
					const target = legalTargets.find((m) => m.to === square);
					if (target) {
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
					moves.map((m) => ({ to: m.to, capture: Boolean(m.captured) })),
				);
			} else {
				setSelectedSquare(null);
				setLegalTargets([]);
			}
		},
		[
			disabled,
			fen,
			legalTargets,
			makeMove,
			onMovePlayed,
			playableColor,
			pendingPromotion,
			position,
			selectedSquare,
		],
	);

	const isLegalTarget = (square: string) =>
		legalTargets.some((m) => m.to === square);

	const renderSquares = () => {
		const rows = rankOrder.map((rank) => (
			<div key={rank} className="chessboard-rank">
				{fileOrder.map((file) => {
					const notation = squareNotation(file, rank);						const piece = board[8 - rank][FILES.indexOf(file)];
					const isDark = (FILES.indexOf(file) + rank) % 2 === 0;

					const classes = [
						"chessboard-square",
						isDark ? "square-dark" : "square-light",
						selectedSquare === notation && "square-selected",
						isLegalTarget(notation) && "square-legal-move",
						highlightedSquares.includes(notation) && "square-highlighted",
						squareClasses[notation],
					]
						.filter(Boolean)
						.join(" ");

					return (
						<div
							key={notation}
							className={classes}
							onClick={() => handleSquareClick(notation)}
							data-square={notation}
							role="button"
							tabIndex={0}
							aria-label={
								piece
									? `${piece.color === "w" ? "White" : "Black"} ${
											{ p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" }[
												piece.type
											]
										} on ${notation}${
										selectedSquare === notation ? ", selected" : ""
									}`
									: notation
							}
							onKeyDown={(e) => {
								if (e.key === "Enter" || e.key === " ") {
									e.preventDefault();
									handleSquareClick(notation);
									return;
								}
								if (e.key === "Escape") {
									setSelectedSquare(null);
									setLegalTargets([]);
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
								const rank = Number(notation[1]) + delta[1];
								if (fileIdx < 0 || fileIdx > 7 || rank < 1 || rank > 8) return;
								const target = document.querySelector<HTMLDivElement>(
									`[data-square="${FILES[fileIdx]}${rank}"]`,
								);
								target?.focus();
							}}
						>
							{isLegalTarget(notation) && !piece && <div className="legal-move-dot" />}
							{isLegalTarget(notation) && piece && (
								<div className="legal-move-capture" />
							)}
							{piece && <PieceComponent type={piece.type} color={piece.color} />}
							{showCoordinates && (
								<>
									{file === fileOrder[0] && (
										<div className="square-rank-label">{rank}</div>
									)}
									{rank === (orientation === "w" ? 1 : 8) && (
										<div className="square-file-label">{file}</div>
									)}
								</>
							)}
						</div>
					);
				})}
			</div>
		));
		return rows;
	};

	return (
		<div className="flex space-x-2 justify-center items-center gap-12 mt-4 w-full">
			<div className="chessboard-container">
				<div className={`chessboard orientation-${orientation} theme-${theme}`}>
					{renderSquares()}
				</div>
				{pendingPromotion && completePromotion && cancelPromotion && (
					<PromotionDialog
						color={orientation === "w" ? "w" : "b"}
						onSelect={completePromotion}
						onCancel={cancelPromotion}
					/>
				)}
			</div>
		</div>
	);
}

export default Chessboard;
