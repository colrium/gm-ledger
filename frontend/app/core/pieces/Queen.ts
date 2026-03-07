import Board from "../Board";
import Square from "../Square";
import { File, PieceColor, Rank } from "../types";
import Piece from "./Piece";



export default class Queen extends Piece {
	constructor(color: PieceColor, position: Square | null = null) {
		super("queen", color, position);
	}

	getLegalMoves(board: Board): Square[] {
		if (!this.position) return [];

		const moves: Square[] = [];
		const fileIndex = "abcdefgh".indexOf(this.position.file);

		// All 8 directions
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
			let currentFile = fileIndex + fileDir;
			let currentRank = this.position.rank + rankDir;

			while (
				currentFile >= 0 &&
				currentFile <= 7 &&
				currentRank >= 1 &&
				currentRank <= 8
			) {
				const targetSquare = new Square(
					"abcdefgh"[currentFile] as File,
					currentRank as Rank,
				);
				const targetPiece = board.getPieceAt(targetSquare);

				if (!targetPiece) {
					moves.push(targetSquare);
				} else {
					if (targetPiece.color !== this.color) {
						moves.push(targetSquare);
					}
					break;
				}

				currentFile += fileDir;
				currentRank += rankDir;
			}
		}

		return moves;
	}

	canMoveTo(target: Square, board: Board): boolean {
		if (!this.position) return false;

		const fileDistance = Math.abs(
			"abcdefgh".indexOf(target.file) -
				"abcdefgh".indexOf(this.position.file),
		);
		const rankDistance = Math.abs(target.rank - this.position.rank);

		const isDiagonal = fileDistance === rankDistance && fileDistance > 0;
		const isStraight =
			(fileDistance === 0 || rankDistance === 0) &&
			(fileDistance > 0 || rankDistance > 0);

		if (!isDiagonal && !isStraight) return false;

		const targetPiece = board.getPieceAt(target);
		if (targetPiece && targetPiece.color === this.color) return false;

		return this.isPathClear(this.position, target, board);
	}
}
