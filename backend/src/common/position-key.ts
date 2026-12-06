/**
 * Search/identity key for a FEN: board, side to move, castling rights and the
 * en-passant square decide the position. The fullmove number never changes an
 * evaluation, and the halfmove clock only matters near the fifty-move draw, so
 * it is kept from 80. Two transpositions therefore share one key.
 */
export function positionKey(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 6) return fen.trim();
  const halfmove = Number(parts[4]);
  const clock = Number.isFinite(halfmove) && halfmove >= 80 ? parts[4] : '0';
  return `${parts[0]} ${parts[1]} ${parts[2]} ${parts[3]} ${clock}`;
}
