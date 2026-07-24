import Board from "../Board";
import Square from "../Square";
import { File, PieceColor, Rank } from "../types";
import Piece from "./Piece";

export default class Rook extends Piece {
	constructor(color: PieceColor, position: Square | null = null) {
		super("rook", color, position);
	}

	getLegalMoves(
		board: Board,
		ignoreFriendlyOccupancy: boolean = false,
	): Square[] {
		if (!this.position) return [];

		const moves: Square[] = [];
		const fileIndex = "abcdefgh".indexOf(this.position.file);

		// Horizontal and vertical directions
		const directions = [
			[0, 1],
			[0, -1],
			[1, 0],
			[-1, 0],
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
					if (
						targetPiece.color !== this.color ||
						(ignoreFriendlyOccupancy &&
							(targetPiece.color === this.color ||
								(targetPiece.color !== this.color &&
									targetPiece.type === "king")))
					) {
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

	canMoveTo(
		target: Square,
		board: Board,
		ignoreFriendlyOccupancy: boolean = false,
	): boolean {
		return this.getLegalMoves(board, ignoreFriendlyOccupancy).some((sq) => sq.equals(target));
	}
}
