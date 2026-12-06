/**
 * Pure model of a player's errors, built from games already in the archive.
 *
 * Stockfish cannot copy a style, so a profile bot copies two measurable things
 * instead: the opening moves the player actually chose, and the size of their
 * mistakes per phase. The bot then plays those openings and picks a move whose
 * evaluation sits near `best - sampledLoss`, which is what makes it feel like
 * the player rather than like the engine at low strength.
 *
 * Everything here is deterministic given its inputs (except the two sampling
 * helpers, which take an injectable random source) so it can be unit tested
 * without an engine or a database.
 */

import { Chess, type Move } from 'chess.js';

export type ProfilePhase = 'opening' | 'middlegame' | 'endgame';

/** One opening choice: from `fen`, the player played `san` `count` times. */
export interface ProfileOpeningNode {
  fen: string;
  san: string;
  count: number;
}

/** Sorted centipawn losses per phase; sampled uniformly when the bot moves. */
export type ProfileLossTable = Record<ProfilePhase, number[]>;

export interface ProfileSource {
  pgn: string;
  /** True when the profiled player had the white pieces in this game. */
  playerWhite: boolean;
  /** The player's rating in this game, when the platform reported one. */
  rating: number | null;
  /** Centipawn loss for each of the player's own analysed moves. */
  losses: { ply: number; cp: number }[];
}

export interface ProfileData {
  openingTree: ProfileOpeningNode[];
  lossTable: ProfileLossTable;
  rating: number;
  gamesUsed: number;
}

/** Plies copied from the repertoire before the engine takes over. */
export const OPENING_PLIES = 12;
/** Games required before a profile is built. */
export const MIN_PROFILE_GAMES = 5;
/** Newest games read for one profile (bounded read, not a full-archive scan). */
export const MAX_PROFILE_GAMES = 60;
/** Rival games queued for analysis on the first build. */
export const RIVAL_ANALYSIS_LIMIT = 30;
/** Newest public games imported when a username has no archive yet. */
export const PROFILE_IMPORT_GAMES = 5;
/** Analysis depth for a profile build: play data, not a full review. */
export const PROFILE_ANALYSIS_DEPTH = 12;
/** Poll gap while a bot build waits for its analyses. */
export const PROFILE_ANALYSIS_POLL_MS = 2_000;
/** Bounded wait: a build reports what finished, a rebuild fills the rest. */
export const PROFILE_ANALYSIS_WAIT_MS = 8 * 60_000;
/** Losses kept per phase: enough for a distribution, bounded in JSON size. */
export const MAX_LOSS_SAMPLES = 120;
/** Fallback loss per phase when the player has no analysed moves there. */
export const DEFAULT_LOSS: Record<ProfilePhase, number> = {
  opening: 12,
  middlegame: 35,
  endgame: 45,
};
export const DEFAULT_RATING = 1500;
/** Stockfish's UCI_Elo bounds; a rating outside them is clamped. */
export const ELO_RANGE = { min: 1320, max: 3190 } as const;

/** Ply ranges per phase, matching the progress report (0-based plies). */
export function phaseForPly(ply: number): ProfilePhase {
  if (ply < 20) return 'opening';
  if (ply < 60) return 'middlegame';
  return 'endgame';
}

/** Ply number of a FEN: `(fullmove - 1) * 2` plus one for Black to move. */
export function plyFromFen(fen: string): number {
  const parts = fen.split(' ');
  const fullmove = Number(parts[5] ?? 1);
  const blackToMove = parts[1] === 'b';
  return Math.max(0, (Number.isFinite(fullmove) ? fullmove - 1 : 0) * 2 + (blackToMove ? 1 : 0));
}

/** Build a profile from sources; unparsable PGNs are skipped, not fatal. */
export function buildProfile(sources: ProfileSource[]): ProfileData {
  const tree = new Map<string, Map<string, number>>();
  const losses: ProfileLossTable = { opening: [], middlegame: [], endgame: [] };
  const ratings: number[] = [];
  let gamesUsed = 0;

  for (const source of sources) {
    const moves = replayPgn(source.pgn);
    if (!moves) continue;
    gamesUsed += 1;
    if (source.rating !== null && Number.isFinite(source.rating)) {
      ratings.push(source.rating);
    }

    const replay = new Chess();
    for (const [index, move] of moves.entries()) {
      const whiteMoved = index % 2 === 0;
      const isPlayer = whiteMoved === source.playerWhite;
      if (isPlayer && index < OPENING_PLIES) {
        const fen = replay.fen();
        const bySan = tree.get(fen) ?? new Map<string, number>();
        bySan.set(move.san, (bySan.get(move.san) ?? 0) + 1);
        tree.set(fen, bySan);
      }
      try {
        replay.move(move.san);
      } catch {
        break;
      }
    }

    for (const loss of source.losses) {
      const cp = Math.max(0, Math.min(1000, Math.round(loss.cp)));
      losses[phaseForPly(loss.ply)].push(cp);
    }
  }

  const openingTree: ProfileOpeningNode[] = [];
  for (const [fen, bySan] of tree) {
    for (const [san, count] of bySan) openingTree.push({ fen, san, count });
  }
  openingTree.sort((a, b) => b.count - a.count || a.fen.localeCompare(b.fen));

  for (const phase of Object.keys(losses) as ProfilePhase[]) {
    losses[phase].sort((a, b) => a - b);
    if (losses[phase].length > MAX_LOSS_SAMPLES) {
      losses[phase] = losses[phase].slice(0, MAX_LOSS_SAMPLES);
    }
  }

  const average = ratings.length
    ? Math.round(ratings.reduce((sum, value) => sum + value, 0) / ratings.length)
    : DEFAULT_RATING;

  return {
    openingTree,
    lossTable: losses,
    rating: Math.max(ELO_RANGE.min, Math.min(ELO_RANGE.max, average)),
    gamesUsed,
  };
}

/** Move list of a PGN, or null when chess.js cannot parse it. */
function replayPgn(pgn: string): Move[] | null {
  const chess = new Chess();
  try {
    chess.loadPgn(pgn);
    return chess.history({ verbose: true });
  } catch {
    return null;
  }
}

/** The player's own choice from `fen`, weighted by how often they played it. */
export function pickOpeningSan(
  tree: ProfileOpeningNode[],
  fen: string,
  random: () => number = Math.random,
): string | null {
  let total = 0;
  for (const node of tree) if (node.fen === fen) total += node.count;
  if (total === 0) return null;

  let target = random() * total;
  for (const node of tree) {
    if (node.fen !== fen) continue;
    target -= node.count;
    if (target < 0) return node.san;
  }
  return null;
}

/** One centipawn loss from the phase's distribution, or the phase default. */
export function sampleLoss(
  table: ProfileLossTable,
  phase: ProfilePhase,
  random: () => number = Math.random,
): number {
  const values = table[phase];
  if (!values || values.length === 0) return DEFAULT_LOSS[phase];
  const index = Math.min(values.length - 1, Math.floor(random() * values.length));
  return values[index]!;
}

export interface CandidateLine {
  cp?: number;
  mate?: number;
  move?: string;
}

/**
 * Pick the candidate closest to `targetCp`. A forced mate is always taken: a
 * bot that declines mate to look human is broken, not stylised.
 */
export function pickCandidate(
  lines: CandidateLine[],
  targetCp: number,
): string | undefined {
  const best = lines[0];
  if (!best) return undefined;
  if (best.mate !== undefined) return best.move;

  const scored = lines.filter(
    (line) => line.move && line.cp !== undefined && line.mate === undefined,
  );
  if (scored.length === 0) return best.move;

  let chosen = scored[0]!;
  for (const line of scored) {
    if (
      Math.abs(line.cp! - targetCp) < Math.abs(chosen.cp! - targetCp) ||
      (Math.abs(line.cp! - targetCp) === Math.abs(chosen.cp! - targetCp) &&
        line.cp! > chosen.cp!)
    ) {
      chosen = line;
    }
  }
  return chosen.move;
}
