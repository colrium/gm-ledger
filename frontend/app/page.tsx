"use client";

import { useEffect, useState } from "react";
import { socket } from "./utils/socket";
import { useStore } from "./store/store";
import { Chessboard } from "@/app/components/Chessboard/Chessboard";
import { Board, FenParser, Square } from "@/app/core";
import { PositionInfo } from "./components/Chessboard/PositionInfo";
import Game from "./core/Game";
import { BoardThemes, PieceColors } from "./core/types";

export default function Home() {
	const [game, setGame] = useState<Game | null>(null);
	const [board, setBoard] = useState<Board>(new Board());
	const { openings, selected, setSelected } = useStore();

	const handleMove = (from: Square, to: Square, board: Board) => {
		setBoard(board);
		console.log(`Move from ${from.notation} to ${to.notation}`);
		console.log(
			`board  board.checkIsCheckmate(PieceColors.WHITE)`,
			board,
		);
	};

	const startDrill = (openingId: number) => {
		if (game) {
			game.reset();
			socket.emit("startDrill", { openingId });
		}
	};
	const dragonFen =
		"rnbqkb1r/pp2pp1p/3p1np1/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq - 0 1";

	return (
		<div className="min-h-screen min-w-screen flex flex-col items-center justify-center">
			<div className="text-center mb-4">
				<h1 className="text-4xl font-bold mb-20">Chess Coach</h1>
				<p className="text-lg text-gray-600"></p>
			</div>
			<Chessboard
				// fen={FenParser.STARTING_FEN}
				fen={
					"3b1q1q/1N2PRQ1/rR3KBr/B4PP1/2Pk1r1b/1P2P1N1/2P2P2/8 b - -"
				}
				orientation={PieceColors.WHITE}
				theme={BoardThemes.TOURNAMENT}
				onMove={handleMove}
				showCoordinates={true}
			/>
		</div>
	);
}
