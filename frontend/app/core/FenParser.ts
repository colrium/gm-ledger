import Board from "./Board";
import { Bishop, King, Knight, Pawn, Piece, Queen, Rook } from "./pieces";
import Square from "./Square";
import { File, PieceColor, Rank } from "./types";

export default class FenParser {
	static readonly STARTING_FEN =
		"rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

	static parsePosition(fen: string): Board {
		const board = new Board();
		const parts = fen.split(" ");
		const position = parts[0];

		const ranks = position.split("/");

		for (let rankIndex = 0; rankIndex < 8; rankIndex++) {
			const rankStr = ranks[rankIndex];
			const rank = (8 - rankIndex) as Rank;
			let fileIndex = 0;

			for (const char of rankStr) {
				if (char >= "1" && char <= "8") {
					fileIndex += parseInt(char);
				} else {
					const file = "abcdefgh"[fileIndex] as File;
					const square = new Square(file, rank);
					const piece = this.charToPiece(char, square);

					if (piece) {
						board.setPieceAt(square, piece);
					}

					fileIndex++;
				}
			}
		}

		return board;
	}

	static boardToFen(board: Board, activeColor: PieceColor = "white"): string {
		let fen = "";

		for (let rank = 8; rank >= 1; rank--) {
			let emptyCount = 0;

			for (const file of "abcdefgh") {
				const square = new Square(file as File, rank as Rank);
				const piece = board.getPieceAt(square);

				if (piece) {
					if (emptyCount > 0) {
						fen += emptyCount;
						emptyCount = 0;
					}
					fen += this.pieceToChar(piece);
				} else {
					emptyCount++;
				}
			}

			if (emptyCount > 0) {
				fen += emptyCount;
			}

			if (rank > 1) {
				fen += "/";
			}
		}

		const activeColorChar = activeColor === "white" ? "w" : "b";
		return `${fen} ${activeColorChar} KQkq - 0 1`;
	}

	private static charToPiece(char: string, square: Square): Piece | null {
		const color: PieceColor =
			char === char.toUpperCase() ? "white" : "black";
		const type = char.toLowerCase();

		switch (type) {
			case "p":
				return new Pawn(color, square);
			case "n":
				return new Knight(color, square);
			case "b":
				return new Bishop(color, square);
			case "r":
				return new Rook(color, square);
			case "q":
				return new Queen(color, square);
			case "k":
				return new King(color, square);
			default:
				return null;
		}
	}

	private static pieceToChar(piece: Piece): string {
		const typeChar = piece.type[0];
		const char = piece.type === "knight" ? "n" : typeChar;
		return piece.color === "white" ? char.toUpperCase() : char;
	}
}
