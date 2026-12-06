import { positionKey } from '../common/position-key';

/** Smallest centipawn gap between the played move and the engine's move. */
export const REVIEW_MIN_GAP_CP = 100;

/**
 * A position decided by this many pawns (for the mover) is not worth
 * reviewing: the best move may be 100cp better in absolute terms while both
 * moves still win or both still lose.
 */
export const REVIEW_DECIDED_PAWNS = 4;

export interface AnalysedMove {
  id: string;
  ply: number;
  san: string;
  bestMove: string | null;
  pv: string | null;
  fenBefore: string;
  /** White-centric pawns. */
  evalBefore: number;
  centipawnLoss: number;
  classification: string;
}

export interface ReviewCandidate {
  moveAnalysisId: string;
  fenBefore: string;
  bestMove: string;
  pv: string | null;
  ply: number;
  san: string;
}

/**
 * The player's colour in a stored game: the linked account's own username
 * compared with the game headers. `null` means the game cannot be attributed
 * to this account, and no card is created from it.
 */
export function playerColorFor(
  game: { whiteUsername: string | null; blackUsername: string | null },
  accountUsername: string,
): 'w' | 'b' | null {
  const name = accountUsername.trim().toLowerCase();
  if (!name) return null;
  if (game.whiteUsername?.trim().toLowerCase() === name) return 'w';
  if (game.blackUsername?.trim().toLowerCase() === name) return 'b';
  return null;
}

/**
 * Select the moves worth a review card: the player's own mistakes and blunders
 * with a clear engine move (at least 100cp better) in a position that was not
 * already decided. Deduped by position key, so the same mistake in two games is
 * one card. Input order is preserved (ply order), so the first occurrence wins.
 */
export function selectReviewCandidates(
  moves: AnalysedMove[],
  playerColor: 'w' | 'b' | null,
  seenPositionKeys: Iterable<string> = [],
): ReviewCandidate[] {
  if (!playerColor) return [];
  const seen = new Set(seenPositionKeys);
  const out: ReviewCandidate[] = [];
  const sign = playerColor === 'w' ? 1 : -1;

  for (const move of moves) {
    const moverIsWhite = move.ply % 2 === 0;
    if (moverIsWhite !== (playerColor === 'w')) continue;
    if (move.classification !== 'MISTAKE' && move.classification !== 'BLUNDER') {
      continue;
    }
    if (move.centipawnLoss < REVIEW_MIN_GAP_CP) continue;
    if (!move.bestMove) continue;
    // Already winning or already lost: the gap does not change the outcome.
    if (Math.abs(move.evalBefore * sign) >= REVIEW_DECIDED_PAWNS) continue;

    const key = positionKey(move.fenBefore);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      moveAnalysisId: move.id,
      fenBefore: move.fenBefore,
      bestMove: move.bestMove,
      pv: move.pv,
      ply: move.ply,
      san: move.san,
    });
  }
  return out;
}
