import { Chess, type Move, type PieceSymbol } from 'chess.js';

export const MAX_HINT_LEVEL = 2;

const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

export interface ReviewHint {
  level: number;
  text: string;
  /** Square to highlight for this level. */
  square: string | null;
}

function findMove(chess: Chess, uci: string): Move | null {
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return null;
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const promotion = uci.length > 4 ? (uci[4] as PieceSymbol) : undefined;
  const legal = chess.moves({ verbose: true }) as Move[];
  return (
    legal.find(
      (move) => move.from === from && move.to === to && move.promotion === promotion,
    ) ?? null
  );
}

/**
 * Progressive hint for a stored card, mirroring the puzzle flow: level 1 names
 * the piece and its source square, level 2 the destination. Neither level
 * returns the full move as UCI.
 */
export function reviewHint(
  fenBefore: string,
  bestMove: string,
  level: number,
): ReviewHint {
  const chess = new Chess(fenBefore);
  const move = findMove(chess, bestMove);
  if (!move) {
    return {
      level,
      text: 'The stored answer cannot be replayed in this position.',
      square: null,
    };
  }
  const piece = PIECE_NAMES[move.piece];
  if (level <= 1) {
    return {
      level: 1,
      text: `Look at your ${piece} on ${move.from}: it has a stronger move.`,
      square: move.from,
    };
  }
  return {
    level: 2,
    text: `The ${piece} on ${move.from} belongs on ${move.to}.`,
    square: move.to,
  };
}

/** SAN of the stored principal variation, replayed through chess.js. */
export function pvSan(fenBefore: string, pv: string | null): string[] {
  if (!pv) return [];
  const chess = new Chess(fenBefore);
  const out: string[] = [];
  for (const uci of pv.split(/\s+/).filter(Boolean)) {
    const move = findMove(chess, uci);
    if (!move) break;
    chess.move({
      from: move.from,
      to: move.to,
      promotion: move.promotion as PieceSymbol | undefined,
    });
    out.push(move.san);
  }
  return out;
}

/** UCI of a stored best move, when it is legal in its own position. */
export function bestMoveSan(fenBefore: string, uci: string): string | null {
  const chess = new Chess(fenBefore);
  return findMove(chess, uci)?.san ?? null;
}
