import Board from "./Board";
import Square from "./Square";

export default class PositionEvaluator {
	static evaluate(board: Board): number {
		let score = 0;

		// Material count
		score += this.getMaterialScore(board);

		// Positional bonuses
		score += this.getPositionalScore(board);

		// Mobility (number of legal moves)
		score += this.getMobilityScore(board);

		return score;
	}

	private static getMaterialScore(board: Board): number {
		let score = 0;
		const whitePieces = board.getAllPieces("white");
		const blackPieces = board.getAllPieces("black");

		whitePieces.forEach((piece) => (score += piece.value));
		blackPieces.forEach((piece) => (score -= piece.value));

		return score;
	}

	private static getPositionalScore(board: Board): number {
		let score = 0;

		// Center control bonus
		const centerSquares = [
			new Square("d", 4),
			new Square("d", 5),
			new Square("e", 4),
			new Square("e", 5),
		];

		centerSquares.forEach((square) => {
			const piece = board.getPieceAt(square);
			if (piece) {
				const bonus = 0.1;
				score += piece.color === "white" ? bonus : -bonus;
			}
		});

		return score;
	}

	private static getMobilityScore(board: Board): number {
		let score = 0;

		const whitePieces = board.getAllPieces("white");
		const blackPieces = board.getAllPieces("black");

		const whiteMoves = whitePieces.reduce(
			(sum, piece) => sum + piece.getLegalMoves(board).length,
			0,
		);
		const blackMoves = blackPieces.reduce(
			(sum, piece) => sum + piece.getLegalMoves(board).length,
			0,
		);

		score = (whiteMoves - blackMoves) * 0.01;

		return score;
	}

	static getMaterialAdvantage(board: Board): {
		white: number;
		black: number;
	} {
		const white = board
			.getAllPieces("white")
			.reduce((sum, p) => sum + p.value, 0);
		const black = board
			.getAllPieces("black")
			.reduce((sum, p) => sum + p.value, 0);

		return { white, black };
	}

	static isEndgame(board: Board): boolean {
		const material = this.getMaterialAdvantage(board);
		const totalMaterial = material.white + material.black;

		// Endgame if total material < 20 (queens gone or minimal pieces)
		return totalMaterial < 20;
	}
}
