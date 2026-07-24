import Board from "../Board";
import Square from "../Square";
import { File, PieceColor, PieceColors, Rank } from "../types";
import Piece from "./Piece";

export default class King extends Piece {
	constructor(color: PieceColor, position: Square | null = null) {
		super("king", color, position);
	}

	getLegalMoves(board: Board): Square[] {
		if (!this.position) return [];

		const moves: Square[] = [];
		const fileIndex = "abcdefgh".indexOf(this.position.file);

		const directions = [
			[0, 1],
			[0, -1],
			[1, 0],
			[-1, 0],
			[-1, -1],
			[-1, 1],
			[1, -1],
			[1, 1],
		];

		for (const [fileDir, rankDir] of directions) {
			const targetFile = fileIndex + fileDir;
			const targetRank = this.position.rank + rankDir;

			if (
				targetFile >= 0 &&
				targetFile <= 7 &&
				targetRank >= 1 &&
				targetRank <= 8
			) {
				const targetSquare = new Square(
					"abcdefgh"[targetFile] as File,
					targetRank as Rank,
				);
				const targetPiece = board.getPieceAt(targetSquare);
                const isTargetSquareAttacked = board.isSquareAttacked(targetSquare, this.color === PieceColors.WHITE ? PieceColors.BLACK : PieceColors.WHITE);
                if ((!targetPiece || targetPiece.color !== this.color) && !isTargetSquareAttacked) {
                    moves.push(targetSquare);
                }
			}
		}

		return moves;
	}

	canMoveTo(target: Square, board: Board): boolean {
		if (!this.position) return false;
        if (this.position.equals(target)) return false;
        
		const distance = this.position.distanceTo(target);
		if (distance !== 1) return false;

		const targetPiece = board.getPieceAt(target);
		return !targetPiece || targetPiece.color !== this.color;
	}
}
