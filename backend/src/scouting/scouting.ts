/**
 * Opponent scouting (frontend Milestone 43, backend Milestone 42). The report
 * is built from the opponent's own stored games: openings they repeat, how
 * those openings score for them, and the lines to prepare against. chess.js
 * replays the PGN, so the prep line is the real movetext.
 */

import { Chess } from 'chess.js';

export const MIN_SCOUTING_GAMES = 3;
export const SCOUTING_SAMPLE = 40;
/** Plies shown in a prep line: enough to reach a middlegame plan. */
export const PREP_PLIES = 10;

export interface ScoutingGame {
  id: string;
  pgn: string;
  /** Already relative to the scouted player, as stored at import. */
  result: string | null;
  openingName: string | null;
  whiteUsername: string | null;
  blackUsername: string | null;
  whiteRating: number | null;
  blackRating: number | null;
  playedAt: string | null;
  platform: string;
}

export interface ScoutOpeningRow {
  name: string;
  color: 'w' | 'b';
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number | null;
  avgRating: number | null;
}

export interface PrepLine {
  color: 'w' | 'b';
  opening: string;
  games: number;
  /** SAN of the line they most often reach, from the start position. */
  sans: string[];
  /** What the scout should study or aim for, phrased from the report. */
  advice: string;
}

export interface ScoutingReport {
  username: string;
  platform: string;
  games: number;
  colors: { color: 'w' | 'b'; games: number }[];
  repertoire: ScoutOpeningRow[];
  prep: PrepLine[];
  strengths: ScoutOpeningRow[];
  weaknesses: ScoutOpeningRow[];
  notes: string[];
}

const round1 = (value: number) => Math.round(value * 10) / 10;

/** The movetext of their game, replayed by chess.js. */
export function firstPlies(pgn: string, limit = PREP_PLIES): string[] {
  try {
    const chess = new Chess();
    chess.loadPgn(pgn);
    return chess.history().slice(0, limit);
  } catch {
    return [];
  }
}

function colorOf(game: ScoutingGame, username: string): 'w' | 'b' | null {
  const key = username.trim().toLowerCase();
  if (game.whiteUsername?.trim().toLowerCase() === key) return 'w';
  if (game.blackUsername?.trim().toLowerCase() === key) return 'b';
  return null;
}

export function buildScoutingReport(
  username: string,
  games: ScoutingGame[],
  platform: string,
): ScoutingReport {
  const rows = new Map<string, ScoutOpeningRow>();
  const lineCounts = new Map<string, Map<string, number>>();
  const ratings: number[] = [];
  let whites = 0;
  let blacks = 0;

  for (const game of games) {
    const color = colorOf(game, username);
    if (!color) continue;
    if (color === 'w') whites++;
    else blacks++;

    const rating = color === 'w' ? game.whiteRating : game.blackRating;
    if (rating !== null && rating > 0) ratings.push(rating);

    const name = game.openingName ?? 'Unknown opening';
    const key = `${color}:${name}`;
    const row = rows.get(key) ?? {
      name,
      color,
      games: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      winRate: null,
      avgRating: null,
    };
    row.games++;
    if (game.result === 'WIN') row.wins++;
    else if (game.result === 'DRAW') row.draws++;
    else if (game.result === 'LOSS') row.losses++;
    row.avgRating =
      rating !== null && rating > 0
        ? row.avgRating === null
          ? rating
          : Math.round((row.avgRating * (row.games - 1) + rating) / row.games)
        : row.avgRating;
    rows.set(key, row);

    const sans = firstPlies(game.pgn);
    if (sans.length > 0) {
      const line = `${color}:${name}`;
      const counts = lineCounts.get(line) ?? new Map<string, number>();
      const signature = sans.join(' ');
      counts.set(signature, (counts.get(signature) ?? 0) + 1);
      lineCounts.set(line, counts);
    }
  }

  const repertoire = [...rows.values()]
    .map((row) => {
      const decisive = row.wins + row.losses;
      return {
        ...row,
        winRate: decisive ? round1((row.wins / decisive) * 100) : null,
      };
    })
    .sort((a, b) => b.games - a.games || a.name.localeCompare(b.name));

  const prep: PrepLine[] = [];
  for (const color of ['w', 'b'] as const) {
    const top = repertoire.find((row) => row.color === color);
    if (!top) continue;
    const counts = lineCounts.get(`${color}:${top.name}`);
    const bestLine = counts
      ? [...counts.entries()].sort((a, b) => b[1] - a[1])[0]
      : null;
    prep.push({
      color,
      opening: top.name,
      games: top.games,
      sans: bestLine ? bestLine[0].split(' ') : [],
      advice:
        color === 'w'
          ? 'They open as White with this. Prepare a reply to it, and drill the first moves.'
          : 'They answer as Black with this. Prepare your main line against it.',
    });
  }

  // Two games is the floor: one 100% line is not a strength or a weakness.
  const rated = repertoire.filter((row) => row.games >= 2 && row.winRate !== null);
  const strengths = [...rated]
    .sort((a, b) => (b.winRate ?? 0) - (a.winRate ?? 0))
    .slice(0, 2);
  const weaknesses = [...rated]
    .sort((a, b) => (a.winRate ?? 0) - (b.winRate ?? 0))
    .slice(0, 2);

  const notes: string[] = [];
  if (games.length > 0) {
    notes.push(`${games.length} stored game${games.length === 1 ? '' : 's'} read`);
  }
  if (whites > 0) notes.push(`${whites} as White`);
  if (blacks > 0) notes.push(`${blacks} as Black`);
  if (ratings.length > 0) {
    const average = Math.round(
      ratings.reduce((sum, value) => sum + value, 0) / ratings.length,
    );
    notes.push(`average rating ${average}`);
  }

  return {
    username,
    platform,
    games: whites + blacks,
    colors: [
      { color: 'w', games: whites },
      { color: 'b', games: blacks },
    ],
    repertoire,
    prep,
    strengths,
    weaknesses,
    notes,
  };
}
