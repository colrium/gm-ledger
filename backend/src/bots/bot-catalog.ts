/**
 * The bots a player can be matched against.
 *
 * Four labelled opponents, from a learner to an advanced club player. The
 * catalog is the only place a bot is described: the API, the controller and
 * the frontend's picker all read these rows.
 *
 * Strength comes from Stockfish's own handicap (`UCI_LimitStrength` +
 * `UCI_Elo`), so a bot is a real opponent, not a canned move list. Ratings
 * must stay inside Stockfish's supported UCI_Elo range (1320-3190).
 */
export interface BotProfile {
  /** Stable id used by the API and the frontend. */
  id: string;
  /** Human-facing name shown in the picker. */
  label: string;
  /** Target strength, passed to the engine as `UCI_Elo`. */
  rating: number;
  /** One line of character for the picker. */
  description: string;
  /** Search depth when no movetime is set (kept low: this is not analysis). */
  depth: number;
  /** Thinking time per move, ms. The bot may not exceed this budget. */
  movetimeMs: number;
  /** Candidate moves to consider. More than one makes its play repeat less. */
  multiPv: number;
  /** Accept a candidate this many centipawns behind the best one. */
  moveWindowCp: number;
}

/** Stockfish's documented `UCI_Elo` bounds; a catalog row outside this fails. */
export const ENGINE_ELO_RANGE = { min: 1320, max: 3190 } as const;

export const BOT_CATALOG: readonly BotProfile[] = Object.freeze([
  {
    id: 'club-player',
    label: 'Club Player',
    rating: 1500,
    description:
      'Intermediate. Punishes loose pieces and simple tactics, but misses deeper plans.',
    depth: 6,
    movetimeMs: 600,
    multiPv: 4,
    moveWindowCp: 40,
  },
  {
    id: 'learner',
    label: 'Learner',
    rating: 1350,
    description:
      'Beginner-friendly. Develops calmly, hangs the occasional tactic, and is happy to trade.',
    depth: 4,
    movetimeMs: 400,
    multiPv: 6,
    moveWindowCp: 150,
  },
  {
    id: 'club-competitor',
    label: 'Club Competitor',
    rating: 1800,
    description:
      'Strong club level. Finds short tactics and punishes loose pieces, but can drift in quiet positions.',
    depth: 9,
    movetimeMs: 700,
    multiPv: 4,
    moveWindowCp: 25,
  },
  {
    id: 'advanced',
    label: 'Advanced',
    rating: 2200,
    description:
      'Advanced. Converts small advantages, defends accurately, and rarely gives a tactic away.',
    depth: 14,
    movetimeMs: 1100,
    multiPv: 3,
    moveWindowCp: 0,
  },
]);

/** Look a bot up by id (`undefined` for an unknown id — callers 404). */
export function findBot(id: string): BotProfile | undefined {
  return BOT_CATALOG.find((bot) => bot.id === id);
}
