import Board from "../Board";
import Square from "../Square";
import { File, PieceColor, PieceType, Rank } from "../types";

export default abstract class Piece {
	readonly type: PieceType;
	readonly color: PieceColor;
	readonly value: number;
	readonly symbol: string;
	protected position: Square | null;

	constructor(
		type: PieceType,
		color: PieceColor,
		position: Square | null = null,
	) {
		this.type = type;
		this.color = color;
		this.position = position;
		this.value = this.calculateValue();
		this.symbol = this.getSymbol();
	}

	private calculateValue(): number {
		const values = {
			pawn: 1,
			knight: 3,
			bishop: 3,
			rook: 5,
			queen: 9,
			king: 0,
		};
		return values[this.type];
	}

	private getSymbol(): string {
        const symbols = {
			king: "\f000",
			queen: "\f001;",
			rook: "&#xf002;",
			bishop: "&#xf003",
			knight: "&#xf004",
			pawn: "U+F005",
			white: {
				/* king: "♚",
				queen: "♛",
				rook: "♜",
				bishop: "♝",
				knight: "♞",
				pawn: "♟", */
				king: "&#xf000",
				queen: "&#xf001;",
				rook: "&#xf002;",
				bishop: "&#xf003",
				knight: "&#xf004",
				pawn: "&#xf005;",
			},
			black: {
				/* king: "♔",
				queen: "♕",
				rook: "♖",
				bishop: "♗",
				knight: "♘",
				pawn: "♙", */
				king: "&#xf000",
				queen: "&#xf001;",
				rook: "&#xf002;",
				bishop: "&#xf003",
				knight: "&#xf004",
				pawn: "&#xf005;",
			},
		};
		return symbols[this.type];
	}

	getPosition(): Square | null {
		return this.position;
	}

	setPosition(square: Square | null): void {
		this.position = square;
	}

	/**
	 * Returns pseudo-legal moves for this piece based on piece movement rules.
	 * These moves may leave the king in check - check filtering is performed
	 * by Board.getAllLegalMoves() before a move is made.
	 * 
	 * @param board The current board state
	 * @returns Array of squares this piece can move to
	 */
	abstract getLegalMoves(board: Board): Square[];

	/**
	 * Validates if a move to the target square is legal for this piece.
	 * Delegates to getLegalMoves() for consistency.
	 * 
	 * @param target The target square
	 * @param board The current board state
	 * @returns True if the move is legal (within piece's legal moves)
	 */
	abstract canMoveTo(target: Square, board: Board, ignoreFriendlyOccupancy?: boolean): boolean;

	protected isPathClear(from: Square, to: Square, board: Board): boolean {
		const fromFile = "abcdefgh".indexOf(from.file);
		const fromRank = from.rank;
		const toFile = "abcdefgh".indexOf(to.file);
		const toRank = to.rank;

		const fileStep = Math.sign(toFile - fromFile);
		const rankStep = Math.sign(toRank - fromRank);

		let currentFile = fromFile + fileStep;
		let currentRank = fromRank + rankStep;

		while (currentFile !== toFile || currentRank !== toRank) {
			const square = new Square(
				"abcdefgh"[currentFile] as File,
				currentRank as Rank,
			);
			if (board.getPieceAt(square)) {
				return false;
			}
			currentFile += fileStep;
			currentRank += rankStep;
		}

		return true;
	}

	clone(): Piece {
		const PieceClass = this.constructor as new (
			color: PieceColor,
			position: Square | null,
		) => Piece;
		return new PieceClass(
			this.color,
			this.position
				? new Square(this.position.file, this.position.rank)
				: null,
		);
	}
}
