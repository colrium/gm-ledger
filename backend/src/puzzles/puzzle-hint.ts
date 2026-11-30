import { Chess } from 'chess.js';
import { type Solution } from './puzzle-solution';

/** Levels are progressive: idea, then source square, then destination. */
export const MAX_HINT_LEVEL = 3;
/** Only the final level reveals a destination, so only it suppresses rating. */
export const DESTINATION_HINT_LEVEL = 3;

export interface PuzzleHint {
  level: number;
  text: string;
  /** Square to highlight, when the level names one. */
  square: string | null;
}

const THEME_LABELS: Record<string, string> = {
  fork: 'fork',
  pin: 'pin',
  skewer: 'skewer',
  discoveredAttack: 'discovered attack',
  doubleCheck: 'double check',
  backRankMate: 'back-rank mate',
  sacrifice: 'sacrifice',
  hangingPiece: 'hanging piece',
  deflection: 'deflection',
  attraction: 'attraction',
  clearance: 'clearance',
  interference: 'interference',
  xRayAttack: 'x-ray attack',
  capturingDefender: 'removing the defender',
  promotion: 'promotion',
  enPassant: 'en passant',
  castling: 'castling',
  mateIn1: 'mate in one',
  mateIn2: 'mate in two',
  mateIn3: 'mate in three',
};

/**
 * Build the hint for one level from the stored solution only.
 *
 * Level 1 names the idea (checkmate, capture, check, the puzzle's tactical
 * theme, or a quiet improvement); level 2 names the source square; level 3
 * names the destination. No future move and no full UCI line is included.
 * Every board fact comes from chess.js, never from parsing SAN by hand.
 */
export function hintFor(
  solution: Solution,
  stepIndex: number,
  level: number,
  themes: string[] = [],
): PuzzleHint {
  const step = solution.steps[stepIndex];
  if (!step) throw new Error('No solution move at this step');
  if (level < 1 || level > MAX_HINT_LEVEL) {
    throw new Error(`Hint level must be between 1 and ${MAX_HINT_LEVEL}`);
  }

  if (level === 2) {
    return {
      level,
      text: `The piece to move is on ${step.uci.slice(0, 2)}.`,
      square: step.uci.slice(0, 2),
    };
  }
  if (level === 3) {
    return {
      level,
      text: `Play the move that lands on ${step.uci.slice(2, 4)}.`,
      square: step.uci.slice(2, 4),
    };
  }

  const after = new Chess(step.fen);
  const theme = themes
    .map((name) => ({ name, label: THEME_LABELS[name] }))
    .find((entry) => entry.label)?.label;

  let text: string;
  if (after.isCheckmate()) {
    text = 'This move is checkmate: find the mating move.';
  } else if (step.captured) {
    text = 'Start with a capture: the tactic needs that piece removed.';
  } else if (step.promotion) {
    text = 'A pawn promotes as part of the idea.';
  } else if (step.flags.includes('k') || step.flags.includes('q')) {
    text = 'Castling is part of the idea; look for the safest king move.';
  } else if (after.isCheck()) {
    text = 'The idea starts with a check, so it is forcing.';
  } else if (theme) {
    text = `The tactical idea is a ${theme}.`;
  } else {
    text = 'The idea is a quiet move that improves your position.';
  }

  return { level, text, square: null };
}
