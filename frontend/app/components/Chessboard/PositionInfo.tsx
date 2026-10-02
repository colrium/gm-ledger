"use client";

import { useMemo } from "react";
import { Chess } from "chess.js";
import { useChessGame } from "@/app/core/ChessGameContext";

/** Standard piece values used for the quick material tally. */
const PIECE_VALUES: Record<string, number> = {
	p: 1,
	n: 3,
	b: 3,
	r: 5,
	q: 9,
	k: 0,
};

export function PositionInfo() {
	const { fen, orientation } = useChessGame();

	const info = useMemo(() => {
		const chess = new Chess(fen);
		let white = 0;
		let black = 0;

		for (const row of chess.board()) {
			for (const sq of row) {
				if (!sq) continue;
				if (sq.color === "w") white += PIECE_VALUES[sq.type];
				else black += PIECE_VALUES[sq.type];
			}
		}

		return {
			turn: chess.turn(),
			inCheck: chess.inCheck(),
			isCheckmate: chess.isCheckmate(),
			isStalemate: chess.isStalemate(),
			isDraw: chess.isDraw(),
			material: { white, black },
			moveNumber: chess.moveNumber(),
		};
	}, [fen]);

	const advantage = info.material.white - info.material.black;
	const formatMaterial = (value: number) =>
		value > 0 ? `+${value}` : `${value}`;

	return (
		<div className="position-info">
			<div className="info-section">
				<h3>Turn</h3>
				<div className="game-phase">
					{info.isCheckmate
						? `Checkmate — ${info.turn === "w" ? "Black" : "White"} wins`
						: info.isStalemate
							? "Stalemate — Draw"
							: info.isDraw
								? "Draw"
								: info.turn === "w"
									? "White to move"
									: "Black to move"}
				</div>
			</div>

			<div className="info-section">
				<h3>Material</h3>
				<div className="material-count">
					<div className="material-white">
						<span className="material-label">White</span>
						<span className="material-value">
							{formatMaterial(advantage >= 0 ? info.material.white : info.material.white - info.material.black)}
						</span>
					</div>
					<div className="material-black">
						<span className="material-label">Black</span>
						<span className="material-value">
							{formatMaterial(advantage <= 0 ? info.material.black : info.material.black - info.material.white)}
						</span>
					</div>
				</div>
			</div>

			<div className="info-section">
				<h3>Status</h3>
				<div className="game-status">
					{info.inCheck && (
						<div className="check-indicator">
							{info.turn === "w" ? "White" : "Black"} in check!
						</div>
					)}
					{!info.inCheck && (
						<div>Move {info.moveNumber} — you are playing {orientation === "w" ? "White" : "Black"}</div>
					)}
				</div>
			</div>
		</div>
	);
}

export default PositionInfo;
