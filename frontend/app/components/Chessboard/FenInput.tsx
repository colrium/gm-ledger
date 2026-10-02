"use client";

import React, { useState } from "react";
import { Chess } from "chess.js";
import { STARTING_FEN } from "@/app/core/types";
import { useChessGame } from "@/app/core/ChessGameContext";

export function FenInput() {
	const { fen, loadFen } = useChessGame();
	const [inputValue, setInputValue] = useState(fen);
	const [error, setError] = useState<string | null>(null);

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		try {
			// chess.js validates the FEN on load.
			new Chess(inputValue.trim());
			loadFen(inputValue.trim());
			setError(null);
		} catch {
			setError("Invalid FEN notation");
		}
	};

	const loadStartingPosition = () => {
		setInputValue(STARTING_FEN);
		loadFen(STARTING_FEN);
		setError(null);
	};

	return (
		<div className="fen-input-container">
			<h3>FEN Position</h3>
			<form onSubmit={handleSubmit} className="fen-form">
				<input
					type="text"
					value={inputValue}
					onChange={(e) => setInputValue(e.target.value)}
					className="fen-input"
					placeholder="Enter FEN notation"
				/>
				<div className="fen-actions">
					<button type="submit" className="btn-load-fen">
						Load Position
					</button>
					<button
						type="button"
						onClick={loadStartingPosition}
						className="btn-reset"
					>
						Starting Position
					</button>
				</div>
			</form>
			{error && <div className="fen-error">{error}</div>}
		</div>
	);
}

export default FenInput;
