import type { Chess } from "chess.js";

/**
 * Why a game ended, in the vocabulary the game library uses.
 *
 * Derived from the live chess.js instance, not a bare FEN: threefold
 * repetition and the fifty-move rule need the position *history*, which a FEN
 * does not carry. `null` while the game is still running.
 */
export type GameEndReason =
	| "checkmate"
	| "stalemate"
	| "insufficient material"
	| "threefold repetition"
	| "fifty-move rule"
	| "draw";

export function gameEndReason(chess: Chess): GameEndReason | null {
	if (!chess.isGameOver()) return null;
	if (chess.isCheckmate()) return "checkmate";
	if (chess.isStalemate()) return "stalemate";
	if (chess.isInsufficientMaterial()) return "insufficient material";
	if (chess.isThreefoldRepetition()) return "threefold repetition";
	if (chess.isDrawByFiftyMoves()) return "fifty-move rule";
	return "draw";
}
