"use client";

import React, { useState } from "react";
import { Board, FenParser, Piece, Square } from "@/app/core";
import { Chessboard } from "../Chessboard/Chessboard";
import { PositionInfo } from "../Chessboard/PositionInfo";
import { MoveHistory } from "../Chessboard/MoveHistory";
import { FenInput } from "../Chessboard/FenInput";
import { PieceColor, PieceColors } from "../../core/types";

export function ChessGame() {
	const [fen, setFen] = useState(FenParser.STARTING_FEN);
	const [board, setBoard] = useState<Board>(() =>
		FenParser.parsePosition(FenParser.STARTING_FEN),
	);
	const [orientation, setOrientation] = useState<PieceColor>(PieceColors.WHITE);
	const [activeColor, setActiveColor] = useState<PieceColor>(PieceColors.WHITE);

	const handleMove = (from: Square, to: Square) => {
		const newBoard = FenParser.parsePosition(fen);
		newBoard.movePiece(from, to);

		const newFen = FenParser.boardToFen(newBoard, activeColor);
		setFen(newFen);
		setBoard(newBoard);

		// Toggle active color
		setActiveColor(activeColor === PieceColors.WHITE ? PieceColors.BLACK : PieceColors.WHITE);
	};

	const handleFenChange = (newFen: string) => {
		setFen(newFen);
		const newBoard = FenParser.parsePosition(newFen);
		setBoard(newBoard);
	};

	const flipBoard = () => {
		setOrientation(orientation === PieceColors.WHITE ? PieceColors.BLACK : PieceColors.WHITE);
	};

	return (
		<div className="chess-game-container">
			<div className="game-main">
				<div className="board-section">
					<Chessboard
						fen={fen}
						orientation={orientation}
						onMove={handleMove}
						showCoordinates={true}
					/>
					<div className="board-controls">
						<button onClick={flipBoard} className="btn-flip">
							🔄 Flip Board
						</button>
					</div>
				</div>

				<div className="info-section">
					<PositionInfo board={board} activeColor={activeColor} />
					<MoveHistory moves={board.getMoveHistory()} />
					<FenInput currentFen={fen} onFenChange={handleFenChange} />
				</div>
			</div>
		</div>
	);
}

export default ChessGame;
