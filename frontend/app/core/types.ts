import { Piece } from "./pieces";
import Square from "./Square";


export enum PieceColors {
	WHITE = "white",
	BLACK = "black",
}
export enum BoardThemes {
	TOURNAMENT = "tournament",
	BROWN = "brown",
	GRAY = "gray"
}
export type BoardTheme =  typeof BoardThemes[keyof typeof BoardThemes];
export type PieceColor = typeof PieceColors[keyof typeof PieceColors];
export type Orientation = typeof PieceColors[keyof typeof PieceColors];
const white = PieceColors.WHITE;
console.log(white);
export enum PieceTypes {
	PAWN = "pawn",
	KNIGHT = "knight",
	BISHOP = "bishop",
	ROOK = "rook",
	QUEEN = "queen",
	KING = "king",
}

export type PieceType = `${PieceTypes}`;
export type File = "a" | "b" | "c" | "d" | "e" | "f" | "g" | "h";
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface SquareCoord {
	file: File;
	rank: Rank;
}
export interface PlayTurn {
  color: PieceColor;
  inCheck: boolean;
  checkmate: boolean;
  stalemate: boolean;
}
export interface Move {
	from: Square;
	to: Square;
	piece: Piece;
	capturedPiece?: Piece;
	timestamp: number;
}