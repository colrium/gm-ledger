import Board from "../Board";
import Square from "../Square";
import { File, PieceColor, Rank } from "../types";
import Piece from "./Piece";

export default class Knight extends Piece {
	constructor(color: PieceColor, position: Square | null = null) {
		super("knight", color, position);
	}

	getLegalMoves(
		board: Board,
		ignoreFriendlyOccupancy: boolean = false,
	): Square[] {
		if (!this.position) return [];

		const moves: Square[] = [];
		const fileIndex = "abcdefgh".indexOf(this.position.file);
		const rank = this.position.rank;

		const offsets = [
			[-2, -1],
			[-2, 1],
			[-1, -2],
			[-1, 2],
			[1, -2],
			[1, 2],
			[2, -1],
			[2, 1],
		];

		for (const [fileOffset, rankOffset] of offsets) {
			const targetFile = fileIndex + fileOffset;
			const targetRank = rank + rankOffset;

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

				if (
					!targetPiece ||
					targetPiece.color !== this.color ||
					(targetPiece && targetPiece.color === this.color &&
						ignoreFriendlyOccupancy)
				) {
					moves.push(targetSquare);
				}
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
