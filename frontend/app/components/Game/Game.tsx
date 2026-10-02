"use client";

import { Chessboard } from "../Chessboard/Chessboard";
import { PositionInfo } from "../Chessboard/PositionInfo";
import { MoveHistory } from "../Chessboard/MoveHistory";
import { FenInput } from "../Chessboard/FenInput";
import { useChessGame } from "@/app/core/ChessGameContext";

export function ChessGame() {
	const { orientation, flipOrientation, undo, reset } = useChessGame();

	return (
		<div className="chess-game-container">
			<div className="game-main">
				<div className="board-section">
					<Chessboard orientation={orientation} showCoordinates />
					<div className="board-controls">
						<button onClick={flipOrientation} className="btn-flip">
							🔄 Flip Board
						</button>
						<button onClick={undo} className="btn-reset">
							↩ Undo
						</button>
						<button onClick={reset} className="btn-reset">
							⟳ New Game
						</button>
					</div>
				</div>

				<div className="info-section">
					<PositionInfo />
					<MoveHistory />
					<FenInput />
				</div>
			</div>
		</div>
	);
}

export default ChessGame;
