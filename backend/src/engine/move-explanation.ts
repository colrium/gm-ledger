import { Chess, type Move, type PieceSymbol } from 'chess.js';
import type { MoveClassification } from '@prisma/client';

/**
 * A short, factual explanation of one played move.
 *
 * Everything here comes from evidence the analysis already produced: the FEN
 * before/after the move, the engine's best move, the opponent's best reply,
 * the evaluation swing and the classification. There is no language model and
 * no claim the engine did not measure: a capture is called a capture, a mate
 * is called a mate, and a quiet move is described by what the evaluation did
 * rather than by an invented plan.
 *
 * The wording is plain coach language in short sentences, and every note
 * states its cost in centipawns: the loss for a worse move, or the evaluation
 * after the move for a good one. Evaluations are named for the side that
 * moved, so a note reads the same for White and for Black.
 *
 * The text is generated once, during analysis, and stored with the move so a
 * review is reproducible and costs nothing to redisplay.
 */
export interface MoveExplanationInput {
  fenBefore: string;
  fenAfter: string;
  san: string;
  playedUci: string;
  /** Engine's best move in `fenBefore`, UCI. */
  bestMove?: string;
  /** Engine's best reply in `fenAfter`, UCI (the opponent's move). */
  bestReply?: string;
  /** White-centric pawns, like the stored analysis. */
  evalBefore: number;
  evalAfter: number;
  centipawnLoss: number;
  classification: MoveClassification;
  /** Mate distance from the side to move in `fenBefore` (the mover). */
  mateBefore?: number;
  /** Mate distance from the side to move in `fenAfter` (the opponent). */
  mateAfter?: number;
  /** Runner-up move in `fenBefore`, UCI (the engine's second choice). */
  secondBest?: string;
  /** How much worse the runner-up is for the mover, in centipawns. */
  secondCostCp?: number;
  /** Material the mover gave up, in pawns (0 when nothing was given). */
  materialGiven?: number;
}

interface ResolvedMove {
  san: string;
  captured?: PieceSymbol;
  promotion?: PieceSymbol;
  check: boolean;
  mate: boolean;
  castle: boolean;
}

const PIECE_NAME: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

/** Resolve a UCI move in a position; null when it is not legal there. */
function resolve(fen: string, uci?: string): ResolvedMove | null {
  if (!uci || uci.length < 4) return null;
  try {
    const chess = new Chess(fen);
    const move = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.slice(4, 5) || 'q',
    }) as Move | null;
    if (!move) return null;
    return {
      san: move.san,
      captured: move.captured,
      promotion: move.promotion,
      check: move.san.includes('+'),
      mate: move.san.includes('#'),
      castle: move.flags.includes('k') || move.flags.includes('q'),
    };
  } catch {
    return null;
  }
}

/** What the move does on the board, without guessing why it was played. */
function motif(move: ResolvedMove): string | null {
  if (move.mate) return 'delivers checkmate';
  if (move.promotion) {
    return `promotes to a ${PIECE_NAME[move.promotion]}`;
  }
  if (move.captured) return `captures the ${PIECE_NAME[move.captured]}`;
  if (move.castle) return 'castles';
  if (move.check) return 'gives check';
  return null;
}

const CLASSIFICATION_LABEL: Record<MoveClassification, string> = {
  BEST: 'Best move',
  EXCELLENT: 'Excellent move',
  GOOD: 'Good move',
  INACCURACY: 'Inaccuracy',
  MISTAKE: 'Mistake',
  BLUNDER: 'Blunder',
  GREAT: 'Great move',
  BRILLIANT: 'Brilliant move',
  BOOK: 'Book move',
};

/** Material in pawns, without a false precision for whole points. */
function points(pawns: number): string {
  return Number.isInteger(pawns) ? `${pawns}` : pawns.toFixed(1);
}

function int(value: number): string {
  return Math.round(value).toLocaleString('en-US');
}

function pluralCentipawns(value: number): string {
  const rounded = Math.round(value);
  return `${int(rounded)} centipawn${rounded === 1 ? '' : 's'}`;
}

/**
 * The evaluation from the mover's point of view, in centipawns. A mate score
 * is named as a mate, never dressed up as a centipawn count.
 */
function evalPhrase(pawnsForMover: number, mateForMover?: number, moverName = ''): string {
  if (mateForMover !== undefined && mateForMover > 0) {
    return `mate in ${mateForMover} for ${moverName}`;
  }
  if (mateForMover !== undefined && mateForMover < 0) {
    return `mate in ${Math.abs(mateForMover)} against ${moverName}`;
  }
  const cp = Math.round(pawnsForMover * 100);
  if (cp === 0) return 'a level position (0 centipawns)';
  return `${cp > 0 ? '+' : '−'}${int(Math.abs(cp))} centipawns`;
}

/** A coarse label for the mover's position, never a claim about the future. */
function state(pawns: number, mate?: number): string {
  if (mate !== undefined && mate > 0) return 'winning';
  if (mate !== undefined && mate < 0) return 'losing';
  if (pawns >= 2) return 'winning';
  if (pawns >= 0.7) return 'better';
  if (pawns > -0.7) return 'balanced';
  if (pawns > -2) return 'worse';
  return 'losing';
}

export function explainMove(input: MoveExplanationInput): string {
  const sign = input.fenBefore.split(' ')[1] === 'w' ? 1 : -1;
  const moverName = sign > 0 ? 'White' : 'Black';
  const opponentName = sign > 0 ? 'Black' : 'White';
  const beforeForMover = input.evalBefore * sign;
  const afterForMover = input.evalAfter * sign;
  const beforeState = state(beforeForMover, input.mateBefore);
  // `mateAfter` is from the opponent's point of view, so negate it for the
  // mover's position description.
  const mateForMoverAfter =
    input.mateAfter !== undefined ? -input.mateAfter : undefined;
  const afterState = state(afterForMover, mateForMoverAfter);
  const best = resolve(input.fenBefore, input.bestMove);
  const reply = resolve(input.fenAfter, input.bestReply);
  const playedBest =
    !!input.bestMove &&
    !!input.playedUci &&
    input.playedUci === input.bestMove;
  const label = CLASSIFICATION_LABEL[input.classification];
  const loss = Math.max(0, input.centipawnLoss);
  const afterEval = evalPhrase(afterForMover, mateForMoverAfter, moverName);

  if (!playedBest && loss < 25 && input.classification !== 'BOOK') {
    // A good move that was not the top choice: say so with the measured
    // cost, not with an explanation of a plan the engine did not give.
    const bestClause = best
      ? `The engine preferred ${best.san}.`
      : 'The engine had a different first choice.';
    return (
      `${label}. ${input.san} is also fine and costs only ` +
      `${pluralCentipawns(loss)}. ${bestClause} After it, the position ` +
      `is ${afterState} for ${moverName} (${afterEval}).`
    );
  }

  if (input.classification === 'BRILLIANT') {
    const runner = resolve(input.fenBefore, input.secondBest);
    const runnerClause = runner
      ? ` The runner-up, ${runner.san}, was ${pluralCentipawns(
          Math.max(0, input.secondCostCp ?? 0),
        )} worse.`
      : '';
    return (
      `Brilliant move. ${input.san} gives up ${points(
        Math.max(0, input.materialGiven ?? 0),
      )} points of material, and the engine still keeps the position ` +
      `${afterState} for ${moverName} (${afterEval}).${runnerClause}`
    );
  }

  if (input.classification === 'GREAT') {
    const second = resolve(input.fenBefore, input.secondBest);
    const runner = second
      ? `the next-best ${second.san}`
      : 'the next-best move';
    return (
      `Great move. ${input.san} was the only move that held the position ` +
      `together: ${runner} was ${pluralCentipawns(
        Math.max(0, input.secondCostCp ?? 0),
      )} worse. ${moverName} stays ${afterState} at ${afterEval}.`
    );
  }

  if (input.classification === 'BOOK') {
    return (
      `Book move. ${input.san} follows the known line and costs ` +
      `${pluralCentipawns(loss)}. The position is ${afterState} for ` +
      `${moverName} (${afterEval}).`
    );
  }

  if (input.classification === 'BEST' || input.classification === 'EXCELLENT') {
    const played = resolve(input.fenBefore, input.playedUci);
    const what = played ? motif(played) : null;
    const whatClause = what
      ? ` It ${what} and keeps the engine's preferred line`
      : ` It follows the engine's preferred line`;
    return (
      `${label}. ${input.san} is the engine's top choice.${whatClause}, ` +
      `so no evaluation is lost: the position stays ${afterState} for ` +
      `${moverName} (${afterEval}).`
    );
  }

  const bestClause = best ? ` The engine preferred ${best.san}.` : '';
  const replyClause = reply
    ? reply.mate
      ? ` ${opponentName} punishes it at once: ${reply.san} is checkmate.`
      : motif(reply)
        ? ` ${opponentName} can answer ${reply.san}, which ${motif(reply)}.`
        : ` ${opponentName} can answer ${reply.san}.`
    : '';
  const decided =
    beforeState === afterState &&
    (afterState === 'winning' || afterState === 'losing');
  const trend = decided
    ? `The outcome was already decided and does not change: ` +
      `${moverName} stays ${afterState}, now at ${afterEval}.`
    : beforeState === afterState
      ? `The position stays ${afterState} for ${moverName} (${afterEval}).`
      : `It turns a ${beforeState} position for ${moverName} ` +
        `(${evalPhrase(beforeForMover, input.mateBefore, moverName)}) into a ` +
        `${afterState} one (${afterEval}).`;
  const mateClause =
    input.mateAfter !== undefined &&
    input.mateAfter > 1 &&
    !reply?.mate
      ? ` There is a forced mate in ${input.mateAfter} for ${opponentName}.`
      : '';

  return (
    `${label}. ${input.san} loses ${pluralCentipawns(loss)}. ${trend}` +
    `${bestClause}${replyClause}${mateClause}`
  );
}
