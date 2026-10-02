import { Injectable } from '@nestjs/common';
import { Chess } from 'chess.js';
import { OPENINGS_SEED } from './data/openings';

export interface OpeningLine {
  eco?: string;
  name: string;
  moves: string; // SAN sequence, e.g. "e4 e5 Nf3 Nc6 Bb5"
  fenAfter?: string;
}

@Injectable()
export class OpeningsService {
  private readonly lines: OpeningLine[] = OPENINGS_SEED;

  /** Return the opening matching the longest prefix of the given SAN moves. */
  detect(sanMoves: string[]): OpeningLine | null {
    let best: OpeningLine | null = null;
    for (const line of this.lines) {
      const lineMoves = line.moves.trim().split(/\s+/);
      const matches = lineMoves.every(
        (move, i) => sanMoves[i] === move,
      );
      if (matches && lineMoves.length > 0) {
        if (!best || lineMoves.length > best.moves.trim().split(/\s+/).length) {
          best = line;
        }
      }
    }
    return best;
  }

  /** Detect the opening from a FEN by replaying SAN history from the game. */
  detectFromHistory(history: string[]): OpeningLine | null {
    return this.detect(history);
  }

  /** Validate that a line's SAN moves are legal (uses chess.js). */
  validateLine(line: OpeningLine): boolean {
    try {
      const chess = new Chess();
      for (const san of line.moves.trim().split(/\s+/)) {
        chess.move(san);
      }
      return true;
    } catch {
      return false;
    }
  }

  list(limit = 100): OpeningLine[] {
    return this.lines.slice(0, limit);
  }

  search(query: string): OpeningLine[] {
    const q = query.toLowerCase();
    return this.lines
      .filter(
        (l) =>
          l.name.toLowerCase().includes(q) ||
          l.eco?.toLowerCase().includes(q),
      )
      .slice(0, 50);
  }
}
