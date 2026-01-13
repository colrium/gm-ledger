import { Chess } from 'chess.js';
import { Socket } from 'socket.io-client';

export interface Opening {
  id: number;
  name: string;
  moves: string[];
  difficulty: number;
}

export class Game {
  chess = new Chess();
  
  constructor(private socket: Socket, private onUpdate: () => void) {
    socket.on('moveResult', (data) => {
      if (data.nextMove) {
        setTimeout(() => {
          this.chess.move(data.nextMove);
          this.onUpdate();
        }, 600);
      }
    });
  }

  makeMove(from: string, to: string, openingId: number, moveIndex: number) {
    const move = this.chess.move({ from, to });
    if (move) {
      this.socket.emit('makeMove', {
        openingId,
        move: move.san,
        moveIndex,
        fen: this.chess.fen()
      });
      this.onUpdate();
    }
    return !!move;
  }

  reset() {
    this.chess.reset();
    this.onUpdate();
  }
}
