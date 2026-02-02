"use client";

import { useEffect, useState } from 'react';
import { socket } from './utils/socket';
import { useStore } from './store/store';
import { Chessboard } from "@/app/components/Chessboard/Chessboard";
import { Board, FenParser, Square } from "@/app/core";
import { PositionInfo } from './components/Chessboard/PositionInfo';
import Game from './core/Game';

export default function Home() {
  const [game, setGame] = useState<Game | null>(null);
  const [board, setBoard] = useState<Board>(new Board());
  const { openings, selected, setSelected } = useStore();

  const handleMove = (from: Square, to: Square, board: Board) => {	
	setBoard(board);
		console.log(`Move from ${from.notation} to ${to.notation}`);
		console.log(`board`, board);
  };

  const startDrill = (openingId: number) => {
    if (game) {
      game.reset();
      socket.emit('startDrill', { openingId });
    }
  };
const dragonFen =
	"rnbqkb1r/pp2pp1p/3p1np1/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq - 0 1";

return (
	<div className="min-h-screen min-w-screen flex items-center justify-center">
		<div className="text-center mb-4">
			<h1 className="text-4xl font-bold mb-20">Chess Coach</h1>
			<p className="text-lg text-gray-600"></p>

			<div className="flex space-x-2 justify-center items-center gap-12 mt-4 w-full">
				<Chessboard
					fen={FenParser.STARTING_FEN}
					orientation="white"
					theme="tournament"
					onMove={handleMove}
					showCoordinates={true}
				/>
				<PositionInfo board={board} />
			</div>
		</div>
	</div>
);
}
