import { Chess, type Move, type PieceSymbol } from 'chess.js';
import type { MoveClassification } from '@prisma/client';

/**
 * A short, factual explanation of one played move.
 *
 * Everything here comes from evidence the analysis already produced: the FEN
 * before/after the move, the engine's best move, the opponent's best reply,
 * the evaluation swing and the classification. There is no language model and
 * no claim the engine did not measure — a capture is called a capture, a mate
 * is called a mate, and a quiet move is described by what the evaluation did
 * rather than by an invented plan.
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
	if (move.castle) return 'castles to safety';
	if (move.check) return 'gives check';
	return null;
}

/** Readable score from the mover's point of view. */
function signed(pawns: number): string {
	return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(2)}`;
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

function pluralCentipawns(value: number): string {
	return `${value} centipawn${value === 1 ? '' : 's'}`;
}

function sentenceFor(move: ResolvedMove): string {
	const what = motif(move);
	return what ? `${move.san} ${what}.` : `${move.san} keeps the engine's line.`;
}

function replySentence(move: ResolvedMove): string {
	const what = motif(move);
	return what
		? ` After the move, the engine replies ${move.san}, which ${what}.`
		: ` The engine's reply is ${move.san}.`;
}

export function explainMove(input: MoveExplanationInput): string {
	const sign = input.fenBefore.split(' ')[1] === 'w' ? 1 : -1;
	const beforeForMover = input.evalBefore * sign;
	const afterForMover = input.evalAfter * sign;
	const beforeState = state(beforeForMover, input.mateBefore);
	// `mateAfter` is from the opponent's point of view, so negate it for the
	// mover's position description.
	const afterState = state(
		afterForMover,
		input.mateAfter !== undefined ? -input.mateAfter : undefined,
	);
	const best = resolve(input.fenBefore, input.bestMove);
	const reply = resolve(input.fenAfter, input.bestReply);
	const playedBest =
		!!input.bestMove &&
		!!input.playedUci &&
		input.playedUci === input.bestMove;
	const label = CLASSIFICATION_LABEL[input.classification];
	const loss = Math.max(0, input.centipawnLoss);

	if (!playedBest && loss < 25) {
		// Good move that was not the top choice: say so with the measured cost,
		// not with an explanation of a plan the engine did not give a reason for.
		const bestClause = best
			? `The engine preferred ${best.san}.`
			: 'The engine had a different first choice.';
		return `${label}. ${bestClause} ${input.san} costs ${pluralCentipawns(
			loss,
		)} and leaves you ${afterState} at ${signed(afterForMover)}.`;
	}

	if (input.classification === 'BRILLIANT') {
		const runner = resolve(input.fenBefore, input.secondBest);
		const runnerClause = runner
			? ` The runner-up, ${runner.san}, was ${pluralCentipawns(
					Math.max(0, input.secondCostCp ?? 0),
				)} worse.`
			: '';
		return `Brilliant move. ${input.san} gives up ${points(
			Math.max(0, input.materialGiven ?? 0),
		)} points of material, and the engine still keeps you ${afterState} at ${signed(
			afterForMover,
		)}.${runnerClause}`;
	}

	if (input.classification === 'GREAT') {
		const second = resolve(input.fenBefore, input.secondBest);
		const runner = second ? `the next-best ${second.san}` : 'the next-best move';
		return `Great move. ${input.san} was the only move that kept the game: ${runner} was ${pluralCentipawns(
			Math.max(0, input.secondCostCp ?? 0),
		)} worse, and the move keeps you ${afterState} at ${signed(
			afterForMover,
		)}.`;
	}

	if (input.classification === 'BEST' || input.classification === 'EXCELLENT') {
		const bestClause = best ? sentenceFor(best) : `${input.san}.`;
		return `The engine's top choice. ${bestClause} It keeps you ${afterState} at ${signed(
			afterForMover,
		)}.`;
	}

	const bestClause = best ? ` The engine's choice was ${best.san}.` : '';
	const replyClause = reply ? replySentence(reply) : '';
	const trend =
		beforeState === afterState
			? `The position stays ${afterState}`
			: `A ${beforeState} position becomes ${afterState}`;
	const mateClause =
		input.mateAfter !== undefined &&
		input.mateAfter > 1 &&
		!reply?.mate
			? ` There is a forced mate in ${input.mateAfter}.`
			: '';

	return `${label}. It loses ${pluralCentipawns(
		loss,
	)}: ${trend} (${signed(beforeForMover)} → ${signed(
		afterForMover,
	)}).${bestClause}${replyClause}${mateClause}`;
}
