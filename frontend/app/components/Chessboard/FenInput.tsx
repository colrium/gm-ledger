import React, { useState } from "react";
import { FenParser } from "@/app/core";

interface FenInputProps {
	currentFen: string;
	onFenChange: (fen: string) => void;
}

export function FenInput({ currentFen, onFenChange }: FenInputProps) {
	const [inputValue, setInputValue] = useState(currentFen);
	const [error, setError] = useState<string | null>(null);

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();

		try {
			// Validate FEN by attempting to parse it
			FenParser.parsePosition(inputValue);
			onFenChange(inputValue);
			setError(null);
		} catch (err) {
			setError("Invalid FEN notation");
		}
	};

	const loadStartingPosition = () => {
		const startingFen = FenParser.STARTING_FEN;
		setInputValue(startingFen);
		onFenChange(startingFen);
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
