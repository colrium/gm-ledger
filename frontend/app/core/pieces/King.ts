import Board from "../Board";
import Square from "../Square";
import { File, PieceColor, PieceColors, Rank } from "../types";
import Piece from "./Piece";

export default class King extends Piece {
	constructor(color: PieceColor, position: Square | null = null) {
		super("king", color, position);
	}

	getLegalMoves(
		board: Board,
		ignoreFriendlyOccupancy: boolean = false,
	): Square[] {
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
				const isTargetSquareAttacked = board.isSquareAttacked(
					targetSquare,
					this.color === PieceColors.WHITE
						? PieceColors.BLACK
						: PieceColors.WHITE,
				);
				const isTargetSquareProtected = board.isSquareProtected(
					targetSquare,
					this.color === PieceColors.WHITE
						? PieceColors.BLACK
						: PieceColors.WHITE,
                );
                console.log(`Checking if ${targetSquare.notation} is attacked:`, isTargetSquareAttacked, `and protected:`, isTargetSquareProtected);
				if (
					(!targetPiece || targetPiece.color !== this.color) &&
					!isTargetSquareAttacked &&
					!isTargetSquareProtected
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
