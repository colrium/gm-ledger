/**
 * Endgame lab (frontend Milestone 42, backend Milestone 41). Rules live here in
 * pure form: the service only loads rows and calls the engine.
 *
 * A drill is a position from the player's own game in an endgame where they
 * had a win to convert or a draw to hold. The goal is a score threshold, not a
 * single move: several moves can convert, and the server must not claim one.
 */

export type EndgameKind = 'win' | 'draw';

/** A winning endgame must keep at least this much advantage, in centipawns. */
export const WIN_KEEP_CP = 80;
/** A drawn endgame must stay within this band, in centipawns. */
export const DRAW_BAND_CP = 80;
/** Positions with an eval under this are not a win to convert yet. */
export const WIN_START_CP = 150;
/** Positions with an eval over this are not a draw to hold. */
export const DRAW_START_CP = 70;

export interface EndgameJudgeInput {
  kind: EndgameKind;
  /** Engine score for the player after the guessed move. */
  scoreCp: number;
}

export interface EndgameVerdict {
  converted: boolean;
  /** `converted`, `held` or `failed`, phrased for the panel. */
  outcome: 'converted' | 'held' | 'failed';
  /** The threshold the score was compared with, in centipawns. */
  targetCp: number;
}

export function judgeEndgame(input: EndgameJudgeInput): EndgameVerdict {
  if (input.kind === 'win') {
    return {
      converted: input.scoreCp >= WIN_KEEP_CP,
      outcome: input.scoreCp >= WIN_KEEP_CP ? 'converted' : 'failed',
      targetCp: WIN_KEEP_CP,
    };
  }
  const held = Math.abs(input.scoreCp) <= DRAW_BAND_CP;
  return {
    converted: held,
    outcome: held ? 'held' : 'failed',
    targetCp: DRAW_BAND_CP,
  };
}

/**
 * Is this stored position a drill of the asked kind? `evalBefore` is the
 * player's own centipawn score in the position before their move.
 */
export function qualifies(kind: EndgameKind, evalBeforeCp: number): boolean {
  return kind === 'win'
    ? evalBeforeCp >= WIN_START_CP
    : Math.abs(evalBeforeCp) <= DRAW_START_CP;
}

/** Conversion rate as a percent, 0 when nothing was attempted. */
export function conversionRate(
  rows: { kind: string; result: string }[],
  kind?: EndgameKind,
): { attempts: number; converted: number; rate: number | null } {
  const scoped = kind ? rows.filter((row) => row.kind === kind) : rows;
  const converted = scoped.filter((row) => row.result === 'converted').length;
  return {
    attempts: scoped.length,
    converted,
    rate: scoped.length > 0 ? Math.round((converted / scoped.length) * 1000) / 10 : null,
  };
}
