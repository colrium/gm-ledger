import React from "react";
import { Board, PositionEvaluator } from "@/app/core";

interface PositionInfoProps {
	board: Board;
	activeColor: "white" | "black";
}

export function PositionInfo({ board, activeColor }: PositionInfoProps) {
	const evaluation = PositionEvaluator.evaluate(board);
	const material = PositionEvaluator.getMaterialAdvantage(board);
	const isEndgame = PositionEvaluator.isEndgame(board);
	const isWhiteInCheck = board.isInCheck("white");
	const isBlackInCheck = board.isInCheck("black");

	const formatEvaluation = (score: number): string => {
		if (Math.abs(score) < 0.01) return "0.00";
		return score > 0 ? `+${score.toFixed(2)}` : score.toFixed(2);
	};

	return (
		<div className="position-info">
			<div className="info-section">
				<h3>Position Evaluation</h3>
				<div
					className={`evaluation ${evaluation > 0 ? "advantage-white" : "advantage-black"}`}
				>
					{formatEvaluation(evaluation)}
				</div>
			</div>

			<div className="info-section">
				<h3>Material Count</h3>
				<div className="material-count">
					<div className="material-white">
						<span className="material-label">White:</span>
						<span className="material-value">{material.white}</span>
					</div>
					<div className="material-black">
						<span className="material-label">Black:</span>
						<span className="material-value">{material.black}</span>
					</div>
				</div>
			</div>

			<div className="info-section">
				<h3>Game Phase</h3>
				<div className="game-phase">
					{isEndgame ? "Endgame" : "Opening/Middlegame"}
				</div>
			</div>

			<div className="info-section">
				<h3>Status</h3>
				<div className="game-status">
					{isWhiteInCheck && (
						<div className="check-indicator">White in Check!</div>
					)}
					{isBlackInCheck && (
						<div className="check-indicator">Black in Check!</div>
					)}
					{!isWhiteInCheck && !isBlackInCheck && (
						<div>No checks - Active: {activeColor}</div>
					)}
				</div>
			</div>
		</div>
	);
}
