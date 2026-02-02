/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useState, useEffect } from "react";
import { Board, Square, Piece, FenParser } from "@/app/core";
import { SquareComponent } from "./SquareComponent";
import { PieceComponent } from "./PieceComponent";

import { PieceColor } from "@/app/core/types";
import "./Chessboard.css";

interface ChessboardProps {
	fen?: string;
	orientation?: PieceColor;
	onMove?: (from: Square, to: Square, board: Board) => void;
  theme?: "tournament" | "brown" | "gray";
	highlightedSquares?: Square[];
	disabled?: boolean;
	showCoordinates?: boolean;
	allowPremoves?: boolean;
}

export function Chessboard({
	fen = FenParser.STARTING_FEN,
	orientation = "white",
  theme="tournament",
	onMove,
	highlightedSquares = [],
	disabled = false,
	showCoordinates = true,
	allowPremoves = false,
}: ChessboardProps) {
	const [board, setBoard] = useState<Board>(() =>
		FenParser.parsePosition(fen),
	);
	const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
	const [legalMoves, setLegalMoves] = useState<Square[]>([]);
	const [lastMove, setLastMove] = useState<{
		from: Square;
		to: Square;
	} | null>(null);

	// Update board when FEN changes
	useEffect(() => {
		setBoard(FenParser.parsePosition(fen));
		setSelectedSquare(null);
		setLegalMoves([]);
	}, [fen]);

	const handleSquareClick = (square: Square) => {
		if (disabled) return;

		// If square already selected
		if (selectedSquare) {
			// Check if clicked square is a legal move
			if (legalMoves.some((s) => s.equals(square))) {
				// Execute move
				const move = board.movePiece(selectedSquare, square);
        
				if (move) {
					setLastMove({ from: selectedSquare, to: square });
					onMove?.(selectedSquare, square, board);
				}
				setSelectedSquare(null);
				setLegalMoves([]);
			} else {
				// Try selecting new piece
				const piece = board.getPieceAt(square);
				if (piece) {
					selectPiece(square, piece);
				} else {
					setSelectedSquare(null);
					setLegalMoves([]);
				}
			}
		} else {
			// Select piece
			const piece = board.getPieceAt(square);
			if (piece) {
				selectPiece(square, piece);
			}
		}
	};

	const selectPiece = (square: Square, piece: Piece) => {
		setSelectedSquare(square);
		const moves = piece.getLegalMoves(board);
		setLegalMoves(moves);
	};

	const isSquareSelected = (square: Square): boolean => {
		return selectedSquare?.equals(square) || false;
	};

	const isSquareLegalMove = (square: Square): boolean => {
		return legalMoves.some((s) => s.equals(square));
	};

	const isSquareHighlighted = (square: Square): boolean => {
		return highlightedSquares.some((s) => s.equals(square));
	};

	const isSquareLastMove = (square: Square): boolean => {
		if (!lastMove) return false;
		return lastMove.from.equals(square) || lastMove.to.equals(square);
	};

	const renderSquares = () => {
		const files = "abcdefgh".split("");
		const ranks =
			orientation === "white"
				? [8, 7, 6, 5, 4, 3, 2, 1]
				: [1, 2, 3, 4, 5, 6, 7, 8];

		return ranks.map((rank) => (
			<div key={rank} className="chessboard-rank">
				{files.map((file) => {
					const square = new Square(file as any, rank as any);
					const piece = board.getPieceAt(square);

					return (
						<SquareComponent
							key={square.notation}
							square={square}
							piece={piece}
							isSelected={isSquareSelected(square)}
							isLegalMove={isSquareLegalMove(square)}
							isHighlighted={isSquareHighlighted(square)}
							isLastMove={isSquareLastMove(square)}
							onClick={() => handleSquareClick(square)}
							showCoordinates={showCoordinates}
						/>
					);
				})}
			</div>
		));
	};

	return (
		<div className={`chessboard-container`}>
			<div className={`chessboard orientation-${orientation} theme-${theme}`}>
				{renderSquares()}
			</div>
		</div>
	);
}
