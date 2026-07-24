import Board from "../Board";
import Square from "../Square";
import { File, PieceColor, Rank } from "../types";
import Piece from "./Piece";

export default class Pawn extends Piece {
	private hasMoved: boolean = false;

	constructor(color: PieceColor, position: Square | null = null) {
		super("pawn", color, position);
	}

	getLegalMoves(
		board: Board,
		ignoreFriendlyOccupancy: boolean = false,
	): Square[] {
		if (!this.position) return [];

		const moves: Square[] = [];
		const direction = this.color === "white" ? 1 : -1;
		const startRank = this.color === "white" ? 2 : 7;
		const fileIndex = "abcdefgh".indexOf(this.position.file);

		// Forward move
		const forwardRank = (this.position.rank + direction) as Rank;
		if (forwardRank >= 1 && forwardRank <= 8) {
			const forwardSquare = new Square(this.position.file, forwardRank);
			if (!board.getPieceAt(forwardSquare)) {
				moves.push(forwardSquare);

				// Double move from start
				if (this.position.rank === startRank) {
					const doubleRank = (this.position.rank +
						2 * direction) as Rank;
					const doubleSquare = new Square(
						this.position.file,
						doubleRank,
					);
					if (!board.getPieceAt(doubleSquare)) {
						moves.push(doubleSquare);
					}
				}
			}
		}

		// Captures
		for (const fileDelta of [-1, 1]) {
			const targetFile = fileIndex + fileDelta;
			if (targetFile >= 0 && targetFile <= 7) {
				const captureSquare = new Square(
					"abcdefgh"[targetFile] as File,
					forwardRank,
				);
				const targetPiece = board.getPieceAt(captureSquare);
				if (
					(targetPiece && targetPiece.color !== this.color) ||
					ignoreFriendlyOccupancy
				) {
					moves.push(captureSquare);
				}

				// En passant capture
				const enPassantSquare = board.getEnPassantSquare();
				if (
					enPassantSquare &&
					captureSquare.equals(enPassantSquare) &&
					!board.getPieceAt(captureSquare)
				) {
					moves.push(captureSquare);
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

	markAsMoved(): void {
		this.hasMoved = true;
	}
}
