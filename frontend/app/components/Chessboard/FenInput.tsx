"use client";

import React, { useState } from "react";
import { Chess } from "chess.js";
import { STARTING_FEN } from "@/app/core/types";
import { useChessGame } from "@/app/core/ChessGameContext";
import { Button, Field, Input, Message, Panel, PanelBody, PanelHeader } from "@/app/components/ui";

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
			setError(
				"That is not a valid FEN. A position looks like rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1.",
			);
		}
	};

	const loadStartingPosition = () => {
		setInputValue(STARTING_FEN);
		loadFen(STARTING_FEN);
		setError(null);
	};

	return (
		<Panel>
			<PanelHeader>Load a position</PanelHeader>
			<PanelBody>
				<form onSubmit={handleSubmit} className="flex flex-col gap-3">
					<Field label="FEN" htmlFor="fen-input">
						<Input
							id="fen-input"
							type="text"
							value={inputValue}
							onChange={(e) => setInputValue(e.target.value)}
							className="font-mono text-xs"
							placeholder="FEN notation"
						/>
					</Field>
					<div className="flex gap-2">
						<Button type="submit" size="sm">
							Load position
						</Button>
						<Button type="button" size="sm" variant="ghost" onClick={loadStartingPosition}>
							Starting position
						</Button>
					</div>
				</form>
				{error && <Message kind="err" className="mt-3">{error}</Message>}
			</PanelBody>
		</Panel>
	);
}

export default FenInput;
