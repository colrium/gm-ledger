"use client";

import { useEffect, useState } from 'react';
import { socket } from './utils/socket';
import { Game } from './core/Game';
import { useStore } from './store/store';
import { Play } from 'lucide-react';

export default function Home() {
  const [game, setGame] = useState<Game | null>(null);
  const [fen, setFen] = useState('start');
  const { openings, selected, setSelected } = useStore();

  useEffect(() => {
    const g = new Game(socket, () => setFen(g.chess.fen()));
    setGame(g);
  }, []);

  const startDrill = (openingId: number) => {
    if (game) {
      game.reset();
      socket.emit('startDrill', { openingId });
    }
  };

  return (
    <div className="min-h-screen bg-gray-900 text-white p-8">
      <h1 className="text-4xl font-bold mb-8">Chess Coach</h1>
      
      <div className="grid grid-cols-2 gap-8">
        <div>
          <h2 className="text-2xl mb-4">Openings</h2>
          {openings.map(op => (
            <div key={op.id} className="bg-gray-800 p-4 mb-2 rounded cursor-pointer hover:bg-gray-700"
                 onClick={() => { setSelected(op); startDrill(op.id); }}>
              <div className="font-bold">{op.name}</div>
              <div className="text-sm text-gray-400">Difficulty: {op.difficulty}/5</div>
            </div>
          ))}
        </div>

        <div>
          <h2 className="text-2xl mb-4">Board</h2>
          <div className="bg-gray-800 p-4 rounded">
            {selected ? (
              <div>
                <p className="mb-4">Playing: {selected.name}</p>
                <p className="text-sm">FEN: {fen}</p>
                <p className="text-sm text-gray-400 mt-4">
                  Implement chessboard UI with drag-and-drop using react-dnd or react-chessboard
                </p>
              </div>
            ) : (
              <p>Select an opening to start</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
