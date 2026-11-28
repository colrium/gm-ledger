"use client";

import { useMemo } from "react";
import { Chess } from "chess.js";
import { useChessGame } from "@/app/core/ChessGameContext";
import { Panel, PanelBody, PanelHeader } from "@/app/components/ui";

/** Standard piece values for the quick material tally. */
const PIECE_VALUES: Record<string, number> = {
	p: 1,
	n: 3,
	b: 3,
	r: 5,
	q: 9,
	k: 0,
};

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

export function PositionInfo() {
	const { fen, orientation } = useChessGame();

	const info = useMemo(() => {
		const chess = new Chess(fen);
		let white = 0;
		let black = 0;
		let kingSquare: string | null = null;

		chess.board().forEach((row, rowIdx) => {
			row.forEach((sq, fileIdx) => {
				if (!sq) return;
				if (sq.color === "w") white += PIECE_VALUES[sq.type];
				else black += PIECE_VALUES[sq.type];
				if (sq.type === "k" && sq.color === chess.turn()) {
					kingSquare = `${FILES[fileIdx]}${8 - rowIdx}`;
				}
			});
		});

		return {
			turn: chess.turn(),
			inCheck: chess.inCheck(),
			isCheckmate: chess.isCheckmate(),
			isStalemate: chess.isStalemate(),
			isDraw: chess.isDraw(),
			isThreefold: chess.isThreefoldRepetition(),
			isInsufficient: chess.isInsufficientMaterial(),
			material: { white, black },
			moveNumber: chess.moveNumber(),
			kingSquare,
		};
	}, [fen]);

	const outcome = info.isCheckmate
		? `Checkmate — ${info.turn === "w" ? "Black" : "White"} wins`
		: info.isStalemate
			? "Stalemate — Draw"
			: info.isThreefold
				? "Draw by threefold repetition"
				: info.isInsufficient
					? "Draw by insufficient material"
					: info.isDraw
						? "Draw"
						: null;

	const playerIsWhite = orientation === "w";
	const playerDelta = playerIsWhite
		? info.material.white - info.material.black
		: info.material.black - info.material.white;

	return (
		<Panel>
			<PanelHeader>Position</PanelHeader>
			<PanelBody className="flex flex-col gap-3">
				<div className="flex items-baseline justify-between gap-3">
					<span className="text-sm font-medium text-ink">
						{outcome ??
							`${info.turn === "w" ? "White" : "Black"} to move`}
					</span>
					<span className="font-mono text-xs text-dim">
						Move {info.moveNumber}
					</span>
				</div>

				{info.inCheck && !outcome && (
					<p className="border-l border-blunder pl-2 text-xs text-blunder">
						{info.turn === "w" ? "White" : "Black"} is in check
						{info.kingSquare ? ` — king on ${info.kingSquare}` : ""}
					</p>
				)}

				<dl className="divide-y divide-seam border-y border-seam">
					<div className="flex items-center justify-between py-1.5">
						<dt className="text-xs text-dim">Material</dt>
						<dd className="font-mono text-xs text-muted">
							{info.material.white} – {info.material.black}
						</dd>
					</div>
					<div className="flex items-center justify-between py-1.5">
						<dt className="text-xs text-dim">
							{playerIsWhite ? "White" : "Black"} (you)
						</dt>
						<dd
							className={`font-mono text-xs font-semibold ${
								playerDelta > 0
									? "text-best"
									: playerDelta < 0
										? "text-blunder"
										: "text-muted"
							}`}
						>
							{playerDelta > 0 ? "+" : ""}
							{playerDelta}
						</dd>
					</div>
				</dl>
			</PanelBody>
		</Panel>
	);
}

export default PositionInfo;
