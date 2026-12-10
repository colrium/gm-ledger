/**
 * Blunder-square heatmap (frontend Milestone 41). Pure: the caller supplies
 * the player's own stored moves, this module counts them per destination
 * square. The board only draws what these rows say.
 */

export type HeatVerdict = 'BLUNDER' | 'MISTAKE' | 'INACCURACY';

export interface HeatMove {
  /** Destination square in algebraic notation (`e4`), already extracted. */
  square: string;
  classification: string;
  gameId: string;
  ply: number;
  san: string;
}

export interface HeatSquare {
  square: string;
  blunders: number;
  mistakes: number;
  inaccuracies: number;
  total: number;
  /** Weighted cost, used only to scale the tint: 3 per blunder, 2 per mistake. */
  weight: number;
  /** One error on this square worth opening, when there is one. */
  sample: { gameId: string; ply: number; san: string } | null;
}

export interface HeatmapReport {
  /** Moves read (every classified move of the player's own in the window). */
  moves: number;
  /** ranked by weight, largest first. */
  squares: HeatSquare[];
  /** Highest weighted square, null when the window holds no error. */
  worst: HeatSquare | null;
}

/** Lower is worse: a blunder outranks a mistake, a mistake an inaccuracy. */
const SEVERITY: Record<HeatVerdict, number> = {
  BLUNDER: 0,
  MISTAKE: 1,
  INACCURACY: 2,
};
const WEIGHT: Record<HeatVerdict, number> = {
  BLUNDER: 3,
  MISTAKE: 2,
  INACCURACY: 1,
};

const isVerdict = (value: string): value is HeatVerdict =>
  value === 'BLUNDER' || value === 'MISTAKE' || value === 'INACCURACY';

const isSquare = (value: string): boolean => /^[a-h][1-8]$/.test(value);

/** The destination square of a UCI move, or null for a malformed value. */
export function destinationSquare(uci: string | null | undefined): string | null {
  if (!uci || uci.length < 4) return null;
  const square = uci.slice(2, 4).toLowerCase();
  return isSquare(square) ? square : null;
}

export function buildHeatmap(moves: HeatMove[]): HeatmapReport {
  const bySquare = new Map<string, HeatSquare>();
  // Severity of the sample in each square, so the worst move is kept.
  const sampleRank = new Map<string, number>();

  for (const move of moves) {
    if (!isSquare(move.square) || !isVerdict(move.classification)) continue;
    const row = bySquare.get(move.square) ?? {
      square: move.square,
      blunders: 0,
      mistakes: 0,
      inaccuracies: 0,
      total: 0,
      weight: 0,
      sample: null,
    };
    row.total++;
    row.weight += WEIGHT[move.classification];
    if (move.classification === 'BLUNDER') row.blunders++;
    else if (move.classification === 'MISTAKE') row.mistakes++;
    else row.inaccuracies++;

    const rank = SEVERITY[move.classification];
    if (rank < (sampleRank.get(move.square) ?? Infinity)) {
      row.sample = { gameId: move.gameId, ply: move.ply, san: move.san };
      sampleRank.set(move.square, rank);
    }
    bySquare.set(move.square, row);
  }

  const squares = [...bySquare.values()].sort(
    (a, b) =>
      b.weight - a.weight ||
      b.blunders - a.blunders ||
      a.square.localeCompare(b.square),
  );

  return {
    moves: moves.length,
    squares,
    worst: squares[0] ?? null,
  };
}
