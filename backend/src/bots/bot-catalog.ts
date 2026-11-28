/**
 * The bots a player can be matched against.
 *
 * v1 ships exactly one: an intermediate club player. The catalog is the only
 * place a bot is described — adding a second labelled bot later means adding a
 * row here (label + Elo + pacing), not touching the API, the controller or the
 * frontend's picker.
 *
 * Strength comes from Stockfish's own handicap (`UCI_LimitStrength` +
 * `UCI_Elo`), so a bot is a real opponent, not a canned move list.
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
]);

/** Look a bot up by id (`undefined` for an unknown id — callers 404). */
export function findBot(id: string): BotProfile | undefined {
  return BOT_CATALOG.find((bot) => bot.id === id);
}
