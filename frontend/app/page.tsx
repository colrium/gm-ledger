"use client";

import { useEffect, useState } from 'react';
import { socket } from './utils/socket';
import { useStore } from './store/store';
import { Chessboard } from "@/app/components/Chessboard/Chessboard";
import { FenParser, Square } from "@/app/core";

export default function Home() {
  const [game, setGame] = useState<Game | null>(null);
  const [fen, setFen] = useState('start');
  const { openings, selected, setSelected } = useStore();

  const handleMove = (from: Square, to: Square) => {
		console.log(`Move from ${from.notation} to ${to.notation}`);
  };

  const startDrill = (openingId: number) => {
    if (game) {
      game.reset();
      socket.emit('startDrill', { openingId });
    }
  };
const dragonFen =
	"rnbqkb1r/pp2pp1p/3p1np1/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq - 0 1";

return <Chessboard 
      fen={dragonFen}
      orientation="white"    
      theme="tournament"
      onMove={handleMove}
      showCoordinates={true} />;
}
