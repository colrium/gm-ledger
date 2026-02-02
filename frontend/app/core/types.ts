import { Piece } from "./pieces";
import Square from "./Square";

export type PieceColor = "white" | "black";
export type PieceType =
	| "pawn"
	| "knight"
	| "bishop"
	| "rook"
	| "queen"
	| "king";
export type File = "a" | "b" | "c" | "d" | "e" | "f" | "g" | "h";
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface SquareCoord {
	file: File;
	rank: Rank;
}
export interface Move {
	from: Square;
	to: Square;
	piece: Piece;
	capturedPiece?: Piece;
	timestamp: number;
}