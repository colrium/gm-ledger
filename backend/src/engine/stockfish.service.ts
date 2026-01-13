import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ChildProcess, spawn } from 'child_process';

@Injectable()
export class StockfishService implements OnModuleDestroy {
  private engine: ChildProcess;
  private buffer: string[] = [];

  constructor() {
    this.engine = spawn('stockfish');
    this.engine.stdout?.on('data', (d: Buffer) =>
      this.buffer.push(d.toString()),
    );
    this.send('uci');
    this.send('setoption name Skill Level value 10');
  }

  private send(cmd: string) {
    if (this.engine.stdin) {
      this.engine.stdin.write(cmd + '\n');
    }
  }

  async getBestMove(fen: string): Promise<string> {
    this.buffer = [];
    this.send(`position fen ${fen}`);
    this.send('go depth 15');

    return new Promise((resolve) => {
      const check = setInterval(() => {
        const match = this.buffer
          .join('')
          .match(/bestmove ([a-h][1-8][a-h][1-8])/);
        if (match) {
          clearInterval(check);
          resolve(match[1]);
        }
      }, 100);
    });
  }

  async evaluate(fen: string): Promise<number> {
    this.buffer = [];
    this.send(`position fen ${fen}`);
    this.send('go depth 12');

    return new Promise((resolve) => {
      const check = setInterval(() => {
        const match = this.buffer.join('').match(/score cp (-?\d+)/);
        if (match) {
          clearInterval(check);
          resolve(parseInt(match[1]) / 100);
        }
      }, 100);
    });
  }

  onModuleDestroy() {
    this.engine.kill();
  }
}
