import { Chess, type Color, type Move } from 'chess.js';
import { positionKey } from '../common/position-key';

/** Plies that count as the opening. */
/**
 * Newest games read for a report or build. A repertoire is about the openings
 * a player actually plays now, so a bounded read is both faster and more
 * relevant than a full-archive scan.
 */
export const MAX_REPERTOIRE_GAMES = 400;

export const OPENING_PLIES = 20;
/** A move losing more than this is a costly deviation. */
export const DEVIATION_MIN_LOSS_CP = 50;
/** A deviation has to repeat in at least this many games to be a repertoire. */
export const DEVIATION_MIN_GAMES = 3;
/** The evaluation this milestone reports per node. */
export const EVAL_PLY = 12;
const DEFAULT_MAX_NODES = 60;

export interface RepertoireMove {
  ply: number;
  san: string;
  fenBefore: string;
  bestMove: string | null;
  playedUci: string | null;
  centipawnLoss: number;
  classification: string;
  /** White-centric pawns after the move. */
  evalAfter: number;
}

export interface RepertoireGame {
  id: string;
  pgn: string;
  /** Player-perspective result (WIN/LOSS/DRAW), as stored. */
  result: string | null;
  whiteUsername: string | null;
  blackUsername: string | null;
  /** Stored per-ply analysis; empty when the game was never analysed. */
  moves: RepertoireMove[];
}

export interface RepertoireNodeReport {
  color: Color;
  fen: string;
  /** The move the player most often played here, when they repeated one. */
  san: string | null;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  /** Percent (0-100) over decisive games. */
  winRate: number | null;
  /** Average white-centric eval at ply 12 of the games through this node. */
  avgEvalAtPly12: number | null;
}

export type ReplacementSource = 'engine' | 'best-scoring';

export interface RepertoireDeviation {
  color: Color;
  fen: string;
  /** The move the player actually played (and repeated). */
  playedSan: string;
  /** Games where this was the first costly deviation. */
  games: number;
  avgCentipawnLoss: number;
  sampleGameIds: string[];
  /** Proposed replacement, UCI and SAN. */
  replacement: string | null;
  replacementSan: string | null;
  source: ReplacementSource;
}

export interface RepertoireReport {
  /** Games read from the archive. */
  games: number;
  /** Games in that archive with stored analysis. */
  analyzed: number;
  colors: { color: Color; games: number }[];
  nodes: RepertoireNodeReport[];
  deviations: RepertoireDeviation[];
}

interface SanStat {
  games: number;
  wins: number;
  losses: number;
}

interface NodeAcc {
  color: Color;
  fen: string;
  gameIds: Set<string>;
  wins: number;
  draws: number;
  losses: number;
  evals: number[];
  sans: Map<string, SanStat>;
  bestMove: string | null;
}

interface DeviationAcc {
  color: Color;
  fen: string;
  playedSan: string;
  losses: number[];
  gameIds: string[];
}

/** The player's colour, matched against every linked username. */
export function userColor(
  game: { whiteUsername: string | null; blackUsername: string | null },
  usernames: Set<string>,
): Color | null {
  const white = game.whiteUsername?.trim().toLowerCase();
  const black = game.blackUsername?.trim().toLowerCase();
  if (white && usernames.has(white)) return 'w';
  if (black && usernames.has(black)) return 'b';
  return null;
}

/** SAN to UCI in a given position, via chess.js. Null when it is not legal. */
export function sanToUci(fen: string, san: string): string | null {
  try {
    const chess = new Chess(fen);
    const move = chess.move(san) as Move | null;
    if (!move) return null;
    return `${move.from}${move.to}${move.promotion ?? ''}`;
  } catch {
    return null;
  }
}

/** Replay a stored PGN through chess.js; null when the PGN is unusable. */
function replay(pgn: string): Move[] | null {
  try {
    const chess = new Chess();
    chess.loadPgn(pgn);
    return chess.history({ verbose: true }) as Move[];
  } catch {
    return null;
  }
}

function winRate(wins: number, losses: number): number | null {
  const decisive = wins + losses;
  return decisive === 0 ? null : Math.round((wins / decisive) * 1000) / 10;
}

/**
 * One pass over the player's own archive:
 *
 * - every opening node they reached, with games, record and the average eval
 *   at ply 12 of those games;
 * - the move they most often played at each node;
 * - the first costly deviation (> 50cp) of each game, grouped by node and kept
 *   when it repeats in at least three games, with a replacement move: the
 *   engine's stored best move when one exists, otherwise the player's own
 *   best-scoring move at that node.
 *
 * Pure and unit-tested: it reads the games it is given and writes nothing.
 */
export function aggregateRepertoire(
  games: RepertoireGame[],
  usernames: Set<string>,
  options: { maxNodes?: number } = {},
): RepertoireReport {
  const nodes = new Map<string, NodeAcc>();
  const deviations = new Map<string, DeviationAcc>();
  const colors = { w: 0, b: 0 };
  let analyzed = 0;

  for (const game of games) {
    const color = userColor(game, usernames);
    if (!color) continue;
    if (game.moves.length > 0) analyzed++;

    const history = replay(game.pgn);
    if (!history) continue;
    colors[color]++;

    const evalAt12 =
      game.moves.find((move) => move.ply === EVAL_PLY)?.evalAfter ?? null;
    const analysedByPly = new Map(game.moves.map((move) => [move.ply, move]));
    let deviationFound = false;

    for (let ply = 0; ply < history.length && ply < OPENING_PLIES; ply++) {
      const move = history[ply]!;
      if ((ply % 2 === 0 ? 'w' : 'b') !== color) continue;

      const key = `${color}:${positionKey(move.before)}`;
      let acc = nodes.get(key);
      if (!acc) {
        acc = {
          color,
          fen: move.before,
          gameIds: new Set(),
          wins: 0,
          draws: 0,
          losses: 0,
          evals: [],
          sans: new Map(),
          bestMove: null,
        };
        nodes.set(key, acc);
      }
      acc.gameIds.add(game.id);
      if (game.result === 'WIN') acc.wins++;
      else if (game.result === 'LOSS') acc.losses++;
      else if (game.result === 'DRAW') acc.draws++;
      if (evalAt12 !== null) acc.evals.push(evalAt12);

      const san = acc.sans.get(move.san) ?? { games: 0, wins: 0, losses: 0 };
      san.games++;
      if (game.result === 'WIN') san.wins++;
      if (game.result === 'LOSS') san.losses++;
      acc.sans.set(move.san, san);

      const analysed = analysedByPly.get(ply);
      if (analysed?.bestMove && !acc.bestMove) acc.bestMove = analysed.bestMove;

      // The first opening move that lost more than 50cp is this game's
      // deviation. Later mistakes happen after the opening is over.
      if (
        !deviationFound &&
        analysed &&
        analysed.centipawnLoss > DEVIATION_MIN_LOSS_CP
      ) {
        deviationFound = true;
        const devKey = `${color}:${positionKey(analysed.fenBefore)}`;
        const dev = deviations.get(devKey) ?? {
          color,
          fen: analysed.fenBefore,
          playedSan: analysed.san,
          losses: [],
          gameIds: [],
        };
        dev.losses.push(analysed.centipawnLoss);
        if (!dev.gameIds.includes(game.id)) dev.gameIds.push(game.id);
        deviations.set(devKey, dev);
      }
    }
  }

  const nodeReports: RepertoireNodeReport[] = [...nodes.entries()]
    .map(([key, acc]) => {
      const top = [...acc.sans.entries()].sort(
        (a, b) => b[1].games - a[1].games || a[0].localeCompare(b[0]),
      )[0];
      return {
        key,
        color: acc.color,
        fen: acc.fen,
        san: top?.[0] ?? null,
        games: acc.gameIds.size,
        wins: acc.wins,
        draws: acc.draws,
        losses: acc.losses,
        winRate: winRate(acc.wins, acc.losses),
        avgEvalAtPly12:
          acc.evals.length > 0
            ? Math.round(
                (acc.evals.reduce((sum, value) => sum + value, 0) /
                  acc.evals.length) *
                  100,
              ) / 100
            : null,
      };
    })
    .sort((a, b) => b.games - a.games || a.fen.localeCompare(b.fen))
    .slice(0, options.maxNodes ?? DEFAULT_MAX_NODES)
    .map(({ key: _key, ...rest }) => rest);

  const deviationReports: RepertoireDeviation[] = [];
  for (const [key, dev] of deviations) {
    if (dev.gameIds.length < DEVIATION_MIN_GAMES) continue;
    const acc = nodes.get(key);
    let replacement: string | null = null;
    let replacementSan: string | null = null;
    let source: ReplacementSource = 'engine';

    if (acc?.bestMove) {
      const san = sanOf(dev.fen, acc.bestMove);
      if (san) {
        replacement = acc.bestMove;
        replacementSan = san;
        source = 'engine';
      }
    }
    if (!replacement) {
      // Fall back to the player's own move with the best record here,
      // excluding the deviation move itself.
      const best = [...(acc?.sans.entries() ?? [])]
        .filter(([san]) => san !== dev.playedSan)
        .map(([san, stat]) => ({ san, stat }))
        .sort(
          (a, b) =>
            (winRate(b.stat.wins, b.stat.losses) ?? -1) -
              (winRate(a.stat.wins, a.stat.losses) ?? -1) ||
            b.stat.games - a.stat.games,
        )[0];
      if (best) {
        const uci = sanToUci(dev.fen, best.san);
        if (uci) {
          replacement = uci;
          replacementSan = best.san;
          source = 'best-scoring';
        }
      }
    }

    deviationReports.push({
      color: dev.color,
      fen: dev.fen,
      playedSan: dev.playedSan,
      games: dev.gameIds.length,
      avgCentipawnLoss: Math.round(
        dev.losses.reduce((sum, value) => sum + value, 0) / dev.losses.length,
      ),
      sampleGameIds: dev.gameIds.slice(0, 3),
      replacement,
      replacementSan,
      source,
    });
  }

  deviationReports.sort(
    (a, b) => b.games - a.games || b.avgCentipawnLoss - a.avgCentipawnLoss,
  );

  return {
    games: colors.w + colors.b,
    analyzed,
    colors: (['w', 'b'] as const)
      .filter((color) => colors[color] > 0)
      .map((color) => ({ color, games: colors[color] })),
    nodes: nodeReports,
    deviations: deviationReports,
  };
}

/** SAN of a UCI move in a position; the engine returns UCI, the UI wants SAN. */
export function sanOf(fen: string, uci: string): string | null {
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return null;
  try {
    const chess = new Chess(fen);
    const move = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined,
    }) as Move | null;
    return move?.san ?? null;
  } catch {
    return null;
  }
}
