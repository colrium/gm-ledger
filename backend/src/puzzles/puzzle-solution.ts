import { Chess, type Color, type PieceSymbol } from 'chess.js';

export interface SolutionStep {
  uci: string;
  san: string;
  /** Position after this move. */
  fen: string;
  color: Color;
  /** chess.js move facts, used to describe a hint without string parsing. */
  flags: string;
  piece: string;
  captured?: string;
  promotion?: string;
}

export interface Solution {
  /** Position the player starts from: after the opponent's setup move. */
  startFen: string;
  playerColor: Color;
  steps: SolutionStep[];
}

/** Pieces + side to move + castling + en-passant: what makes a position "the same". */
export function positionKey(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

/**
 * Replay a stored solution. Lichess's `Moves` column starts with the
 * *opponent's* setup move, so the player's first move is index 1. chess.js
 * decides legality and SAN; nothing here re-implements chess rules.
 */
export function replaySolution(fen: string, moves: string): Solution {
  const ucis = moves.split(/\s+/).filter(Boolean);
  if (ucis.length < 2) {
    throw new Error('A puzzle needs a setup move and at least one solution move');
  }

  const chess = new Chess(fen);
  const steps = ucis.map((uci): SolutionStep => {
    const move = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? (uci[4] as PieceSymbol) : undefined,
    });
    return {
      uci: `${move.from}${move.to}${move.promotion ?? ''}`,
      san: move.san,
      fen: chess.fen(),
      color: move.color,
      flags: move.flags,
      piece: move.piece,
      captured: move.captured,
      promotion: move.promotion,
    };
  });

  return {
    startFen: steps[0]!.fen,
    // The setup mover is the opponent, so the player has the other colour.
    playerColor: steps[0]!.color === 'w' ? 'b' : 'w',
    steps,
  };
}

export interface AttemptCheck {
  correct: boolean;
  /** Opponent's reply to apply after a correct, non-final move. */
  reply: { uci: string; san: string; fen: string } | null;
  /** True when this move finished the puzzle. */
  solved: boolean;
  /** Index into `steps` of the move the player was expected to play. */
  step: number;
}

/**
 * Check a played UCI move against the solution.
 *
 * `fen` is the position the move was played in (the client sends it, so the
 * check is stateless). Throws for a position that is not one of the player's
 * turns in this line — that is a stale/forged request, not a wrong answer.
 */
export function checkAttempt(
  solution: Solution,
  fen: string,
  uci: string,
): AttemptCheck {
  const key = positionKey(fen);
  const index = solution.steps.findIndex(
    (step, i) =>
      i % 2 === 1 &&
      positionKey(i === 1 ? solution.startFen : solution.steps[i - 1]!.fen) === key,
  );
  if (index === -1) {
    throw new Error('That position is not a puzzle move for the player');
  }

  const expected = solution.steps[index]!;
  if (expected.uci !== uci) {
    return { correct: false, reply: null, solved: false, step: index };
  }

  const reply = solution.steps[index + 1];
  const nextPlayerMove = solution.steps[index + 2];
  return {
    correct: true,
    reply: reply ? { uci: reply.uci, san: reply.san, fen: reply.fen } : null,
    solved: !nextPlayerMove,
    step: index,
  };
}

/** Position the player is to move in for solution step `stepIndex` (odd). */
export function fenAtStep(solution: Solution, stepIndex: number): string {
  return stepIndex === 1
    ? solution.startFen
    : solution.steps[stepIndex - 1]!.fen;
}

/** Full solution in SAN, for the result panel after the puzzle is solved. */
export function solutionSan(solution: Solution): { san: string; uci: string }[] {
  return solution.steps.map(({ san, uci }) => ({ san, uci }));
}
