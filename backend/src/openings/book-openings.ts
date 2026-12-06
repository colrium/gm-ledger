import { Chess } from 'chess.js';

/** One row of the Lichess chess-openings book. */
export interface BookOpening {
  eco: string;
  name: string;
  /** Space-separated SAN moves from the start position. */
  moves: string;
}

/** The identity of a book line: a repeated eco+name can transpose. */
export function bookKey(line: Pick<BookOpening, 'eco' | 'name' | 'moves'>): string {
  return `${line.eco}\u0000${line.name}\u0000${line.moves}`;
}

/**
 * Parse one PGN into SAN with chess.js, so an illegal or malformed line fails
 * at import time instead of becoming a broken drill.
 */
export function sanFromPgn(pgn: string, where = 'opening'): string[] {
  const chess = new Chess();
  try {
    chess.loadPgn(pgn);
  } catch (err) {
    throw new Error(`${where}: unreadable PGN (${(err as Error).message})`);
  }
  const moves = chess.history();
  if (moves.length === 0) {
    throw new Error(`${where}: the PGN has no moves`);
  }
  return moves;
}

/** Parse a `eco\tname\tpgn` row from one of the source TSVs. */
export function parseBookRow(
  columns: string[],
  where = 'opening',
): BookOpening {
  if (columns.length !== 3) {
    throw new Error(`${where}: expected 3 TSV columns, got ${columns.length}`);
  }
  const [eco, name, pgn] = columns.map((value) => value.trim());
  if (!eco || !name || !pgn) {
    throw new Error(`${where}: eco, name and pgn are all required`);
  }
  return { eco, name, moves: sanFromPgn(pgn, where).join(' ') };
}

/** Replay a stored line and return the FEN it reaches. */
export function replayBookLine(line: BookOpening): string {
  const chess = new Chess();
  for (const san of line.moves.trim().split(/\s+/)) {
    try {
      chess.move(san);
    } catch {
      throw new Error(
        `${line.eco} ${line.name}: "${san}" is not legal in the line`,
      );
    }
  }
  return chess.fen();
}
