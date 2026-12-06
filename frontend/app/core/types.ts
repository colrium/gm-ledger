/**
 * Shared chess domain types for GML, mapped onto chess.js primitives.
 *
 * chess.js is the single source of truth for rules, move generation and
 * validation; these types keep our components and stores strongly typed
 * without re-implementing any chess logic.
 */
import type { Color, Move as ChessJsMove, Square } from "chess.js";

export const STARTING_FEN =
	"rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export type PieceColor = Color;
export type PieceType = "p" | "n" | "b" | "r" | "q" | "k";

export const PieceColors = {
	WHITE: "w" as PieceColor,
	BLACK: "b" as PieceColor,
};

export type BoardTheme = "tournament" | "brown" | "gray" | "blue";

export const BoardThemes = {
	TOURNAMENT: "tournament" as BoardTheme,
	BROWN: "brown" as BoardTheme,
	GRAY: "gray" as BoardTheme,
	BLUE: "blue" as BoardTheme,
};

export type Orientation = PieceColor;

/** Minimal shape components need for rendering a piece. */
export interface RenderPiece {
	type: PieceType;
	color: PieceColor;
}

/** Serializable move summary for history lists and socket payloads. */
export interface MoveSummary {
	san: string;
	from: Square;
	to: Square;
	piece: PieceType;
	color: PieceColor;
	captured?: PieceType;
	promotion?: string;
	check: boolean;
	checkmate: boolean;
	stalemate: boolean;
}

export function toMoveSummary(move: ChessJsMove): MoveSummary {
	return {
		san: move.san,
		from: move.from,
		to: move.to,
		piece: move.piece,
		color: move.color,
		captured: move.captured,
		promotion: move.promotion,
		check: move.san.includes("+"),
		checkmate: move.san.includes("#"),
		stalemate: false,
	};
}
