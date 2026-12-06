import { Chess, type Move, type PieceSymbol } from 'chess.js';

/** Apply a UCI move to `chess`; null when it is malformed or illegal. */
export function applyUci(chess: Chess, uci: string): Move | null {
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return null;
  try {
    return chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? (uci[4] as PieceSymbol) : undefined,
    });
  } catch {
    return null;
  }
}
