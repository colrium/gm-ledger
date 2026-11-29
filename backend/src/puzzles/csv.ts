import { Chess } from 'chess.js';

/**
 * Lichess puzzle CSV columns:
 * `PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags`
 *
 * The export is CC0 but hundreds of MB; the importer reads a bounded slice.
 * Parsing lives here (not in the script) so it can be unit tested.
 */
export interface PuzzleCsvRow {
  id: string;
  fen: string;
  moves: string;
  rating: number;
  themes: string[];
  gameUrl: string | null;
  openingTags: string[];
}

/**
 * One CSV line → a puzzle, or null when the row cannot be replayed with
 * chess.js (malformed headers, illegal moves). Never trust the file.
 *
 * The export has no quoted or comma-bearing fields (themes and opening tags
 * are space-separated), so the columns split on commas directly.
 */
export function parsePuzzleRow(line: string): PuzzleCsvRow | null {
  const columns = line.split(',');
  if (columns.length < 3) return null;

  const [id, fen, moves, ratingRaw, , , , themes, gameUrl, openingTags] = columns;
  if (!id || !fen || !moves) return null;
  const rating = Number(ratingRaw);
  if (!Number.isFinite(rating)) return null;

  const ucis = moves.split(/\s+/).filter(Boolean);
  if (ucis.length < 2) return null;

  const chess = new Chess();
  try {
    chess.load(fen);
    for (const uci of ucis) {
      chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined,
      });
    }
  } catch {
    return null;
  }

  return {
    id,
    fen,
    moves: ucis.join(' '),
    rating,
    themes: (themes ?? '').split(/\s+/).filter(Boolean),
    gameUrl: gameUrl ? gameUrl : null,
    openingTags: (openingTags ?? '').split(/\s+/).filter(Boolean),
  };
}
