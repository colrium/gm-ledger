import { Piece } from "./pieces";
import Square from "./Square";
import { File, PieceColor, Rank } from "./types";

export default class Board {
	private squares: Map<string, Piece | null>;
	private moveHistory: Move[] = [];

	constructor() {
		this.squares = new Map();
		this.initializeEmpty();
	}

	private initializeEmpty(): void {
		for (let rank = 1; rank <= 8; rank++) {
			for (const file of "abcdefgh") {
				const square = new Square(file as File, rank as Rank);
				this.squares.set(square.notation, null);
			}
		}
	}

	getPieceAt(square: Square): Piece | null {
		return this.squares.get(square.notation) || null;
	}

	setPieceAt(square: Square, piece: Piece | null): void {
		this.squares.set(square.notation, piece);
		if (piece) {
			piece.setPosition(square);
		}
	}

	movePiece(from: Square, to: Square): Move | null {
		const piece = this.getPieceAt(from);
		if (!piece) return null;

		const capturedPiece = this.getPieceAt(to);

		this.setPieceAt(to, piece);
		this.setPieceAt(from, null);

		const move: Move = {
			from,
			to,
			piece,
			capturedPiece: capturedPiece || undefined,
			timestamp: Date.now(),
		};

		this.moveHistory.push(move);
		return move;
	}

	getAllPieces(color?: PieceColor): Piece[] {
		const pieces: Piece[] = [];
		this.squares.forEach((piece) => {
			if (piece && (!color || piece.color === color)) {
				pieces.push(piece);
			}
		});
		return pieces;
	}

	findKing(color: PieceColor): Piece | null {
		return this.getAllPieces(color).find((p) => p.type === "king") || null;
	}

	isSquareAttacked(square: Square, byColor: PieceColor): boolean {
		const attackers = this.getAllPieces(byColor);
		return attackers.some((piece) => piece.canMoveTo(square, this));
	}

	isInCheck(color: PieceColor): boolean {
		const king = this.findKing(color);
		if (!king || !king.getPosition()) return false;

		const opponentColor = color === "white" ? "black" : "white";
		return this.isSquareAttacked(king.getPosition()!, opponentColor);
	}

	clone(): Board {
		const newBoard = new Board();
		this.squares.forEach((piece, notation) => {
			if (piece) {
				const square = Square.fromNotation(notation);
				newBoard.setPieceAt(square, piece.clone());
			}
		});
		return newBoard;
	}

	getMoveHistory(): Move[] {
		return [...this.moveHistory];
	}

	clear(): void {
		this.squares.forEach((_, notation) => {
			this.squares.set(notation, null);
		});
		this.moveHistory = [];
	}
}

export interface Move {
	from: Square;
	to: Square;
	piece: Piece;
	capturedPiece?: Piece;
	timestamp: number;
}
