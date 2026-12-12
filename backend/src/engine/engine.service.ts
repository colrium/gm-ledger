import { Injectable, Logger } from '@nestjs/common';
import { Chess } from 'chess.js';
import type { PieceSymbol } from 'chess.js';
import {
	StockfishService,
	type EngineEvaluation,
	type EngineLine,
} from './stockfish.service';
import { PrismaService } from '../prisma/prisma.service';
import { AnalysisCancelledError } from '../common/analysis-cancelled.error';
import { explainMove } from './move-explanation';
import { analysisRating } from './analysis-rating';
import { moveAccuracy as accuracyForMove, winPercent } from './accuracy';
import type { MoveClassification } from '@prisma/client';

export interface MoveEval {
	ply: number;
	san: string;
	/** The move actually played at this ply, UCI. */
	playedUci: string;
	/** Engine's best move in `fenBefore`, UCI (the arrow for this ply). */
	bestMove: string;
	/** Principal variation from `fenBefore`, UCI. */
	pv?: string[];
	fenBefore: string;
	evalBefore: number; // white-centric pawns
	evalAfter: number; // white-centric pawns
	centipawnLoss: number;
	classification: MoveClassification;
	/** Stored, engine-grounded note shown in the review panel. */
	explanation: string;
	/** The mover's remaining clock after the move, when the PGN carried one. */
	clockMs?: number | null;
}

/** Extra evidence used to promote a best move to GREAT or BRILLIANT. */
export interface MoveEvidence {
	/** The engine's runner-up line in `fenBefore`, side-to-move values. */
	second?: { move?: string; cp?: number; mate?: number };
	/** Net material change for the mover, in pawns (negative = gave up). */
	materialDelta?: number;
	playedUci?: string;
	bestMove?: string;
}

export interface PgnAnalysisResult {
	moves: MoveEval[];
	accuracyWhite: number;
	accuracyBlack: number;
	/** Estimated rating from each colour's average centipawn loss, or null. */
	ratingWhite: number | null;
	ratingBlack: number | null;
	blunderCount: number;
	mistakeCount: number;
	inaccuracyCount: number;
	/** Share of positions served from EvalCache (0–1). */
	cacheHitRate?: number;
	/** Engine build that produced these scores. */
	engineVersion: string;
}

export interface AnalyseOptions {
	depth?: number;
	/** Skip the eval cache (e.g. for benchmarking). */
	skipCache?: boolean;
	/** Aborts between plies; used by `POST /api/analysis/:gameId/cancel`. */
	signal?: AbortSignal;
	/** Called after each ply completes: (done, total). */
	onProgress?: (done: number, total: number) => void;
	/** Remaining clock per after-move FEN, parsed from PGN comments. */
	clockByFen?: Map<string, number>;
}

@Injectable()
export class EngineService {
	private readonly logger = new Logger(EngineService.name);

	constructor(
		private readonly stockfish: StockfishService,
		private readonly prisma: PrismaService,
	) {}

	/** Evaluate a single FEN position from the side-to-move's perspective. */
	async evaluateFen(fen: string, depth = 18): Promise<EngineEvaluation> {
		const result = await this.evaluateCached(fen, depth, false, 1);
		// A live single-position read has no runner-up: always answer one line,
		// even if the cache row was upgraded by a whole-game two-line search.
		return {
			depth: result.depth,
			cp: result.cp,
			mate: result.mate,
			bestMove: result.bestMove,
			pv: result.pv,
			lines: result.lines?.slice(0, 1),
		};
	}

	/**
	 * Convert a side-to-move centipawn score into a white-centric pawn score.
	 * Mate scores are clamped to ±(20 pawns).
	 */
	toWhiteCentiPawns(evaluation: EngineEvaluation, fen: string): number {
		const turn = fen.split(' ')[1] === 'w' ? 1 : -1;
		if (evaluation.mate !== undefined) {
			const pawns = evaluation.mate > 0 ? 20 : -20;
			return turn * pawns;
		}
		return (turn * (evaluation.cp ?? 0)) / 100;
	}

	/**
	 * Score a candidate move from the mover's perspective, in centipawns.
	 * Mate values are clamped to ±2000 so callers can compare candidates.
	 * Goes through `evaluateCached`, so a position already analysed is free.
	 * Returns null for a malformed or illegal move.
	 */
	async scoreMove(fen: string, uci: string, depth = 12): Promise<number | null> {
		if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return null;
		const chess = new Chess(fen);
		try {
			chess.move({
				from: uci.slice(0, 2),
				to: uci.slice(2, 4),
				promotion: uci.length > 4 ? (uci[4] as PieceSymbol) : undefined,
			});
		} catch {
			return null;
		}
		// The search scores the position after the move for the opponent.
		const after = await this.evaluateCached(chess.fen(), depth);
		if (after.mate !== undefined) return after.mate > 0 ? -2000 : 2000;
		return -(after.cp ?? 0);
	}

	/** Analyse a whole game given its move list in SAN (from the starting position). */
	async analyseSanMoves(
		sanMoves: string[],
		depth = 16,
		options: AnalyseOptions = {},
	): Promise<PgnAnalysisResult> {
		const chess = new Chess();
		const fens: string[] = [chess.fen()];
		const played: string[] = [];
		for (const san of sanMoves) {
			// chess.js owns the move; we only record what it applied, in UCI.
			const move = chess.move(san);
			played.push(
				move ? `${move.from}${move.to}${move.promotion ?? ''}` : '',
			);
			fens.push(chess.fen());
		}

		const evaluations = await this.evaluatePositions(
			fens,
			depth,
			options.skipCache,
			options.signal,
			(done) => options.onProgress?.(done, sanMoves.length),
			2,
		);

		const moves: MoveEval[] = [];
		for (let ply = 0; ply < sanMoves.length; ply++) {
			const fenBefore = fens[ply];
			const before = evaluations.get(this.positionKey(fenBefore))!;
			const after = evaluations.get(this.positionKey(fens[ply + 1]))!;
			const evalBefore = this.toWhiteCentiPawns(before, fenBefore);
			const evalAfter = this.toWhiteCentiPawns(after, fens[ply + 1]);
			const mover = fenBefore.split(' ')[1] === 'w' ? 'w' : 'b';
			const sign = mover === 'w' ? 1 : -1;
			const lossRaw = (evalBefore - evalAfter) * sign * 100;
			const centipawnLoss = Math.max(0, Math.round(lossRaw));
			const materialDelta = this.materialDelta(
				fenBefore,
				fens[ply + 1],
				mover,
			);
			const second =
				before.secondCp !== undefined || before.secondMate !== undefined
					? {
							...(before.secondBest ? { move: before.secondBest } : {}),
							...(before.secondCp !== undefined
								? { cp: before.secondCp }
								: {}),
							...(before.secondMate !== undefined
								? { mate: before.secondMate }
								: {}),
						}
					: undefined;

			const classification = this.classifyMove(
				centipawnLoss,
				evalBefore,
				evalAfter,
				mover,
				{
					second,
					materialDelta,
					playedUci: played[ply] ?? '',
					bestMove: before.bestMove,
				},
			);

			moves.push({
				ply,
				san: sanMoves[ply],
				playedUci: played[ply] ?? '',
				bestMove: before.bestMove ?? '',
				...(before.pv ? { pv: before.pv } : {}),
				fenBefore,
				evalBefore,
				evalAfter,
				centipawnLoss,
				classification,
				explanation: explainMove({
					fenBefore,
					fenAfter: fens[ply + 1],
					san: sanMoves[ply],
					playedUci: played[ply] ?? '',
					bestMove: before.bestMove,
					// The engine's best answer in the position the played move
					// reached — evidence for what the move allowed, not a guess.
					bestReply: after.bestMove,
					evalBefore,
					evalAfter,
					centipawnLoss,
					classification,
					mateBefore: before.mate,
					mateAfter: after.mate,
					secondBest: before.secondBest,
					secondCostCp: this.runnerUpCost(
						{ cp: before.secondCp, mate: before.secondMate },
						evalBefore,
						mover,
					),
					materialGiven: Math.max(0, -materialDelta),
				}),
				clockMs: options.clockByFen?.get(fens[ply + 1]) ?? null,
			});
		}

		const cacheLookups = evaluations.size;
		const cacheHits = [...evaluations.values()].filter(
			(evaluation) => evaluation.fromCache,
		).length;

		const accuracyWhite = this.computeAccuracy(moves, 'w');
		const accuracyBlack = this.computeAccuracy(moves, 'b');
		const ratingWhite = this.computeRating(moves, 'w');
		const ratingBlack = this.computeRating(moves, 'b');

		return {
			moves,
			accuracyWhite,
			accuracyBlack,
			ratingWhite,
			ratingBlack,
			blunderCount: moves.filter((m) => m.classification === 'BLUNDER')
				.length,
			mistakeCount: moves.filter((m) => m.classification === 'MISTAKE')
				.length,
			inaccuracyCount: moves.filter(
				(m) => m.classification === 'INACCURACY',
			).length,
			cacheHitRate: cacheLookups > 0 ? cacheHits / cacheLookups : 0,
			engineVersion: this.engineVersion(),
		};
	}

	/**
	 * Threshold classification, adjusted for the position's own result.
	 *
	 * Centipawn loss alone calls +9.0 → +6.0 a 300cp BLUNDER even though the
	 * mover is still winning by six pawns. When the move does not change the
	 * outcome — the mover was already decided-winning and still is, or already
	 * decided-lost and still is — severity is capped at INACCURACY. A move that
	 * changes that state (+9.0 → +1.0, or +9.0 → mate against) keeps its weight.
	 * `evalBefore`/`evalAfter` are white-centric; `mover` picks the sign.
	 */
	classifyMove(
		centipawnLoss: number,
		evalBefore: number,
		evalAfter: number,
		mover: 'w' | 'b',
		evidence: MoveEvidence = {},
	): MoveClassification {
		const sign = mover === 'w' ? 1 : -1;
		const before = evalBefore * sign;
		const after = evalAfter * sign;
		const DECIDED = 4;
		// A mate score (clamped to ±20 pawns) is never softened: walking into mate
		// from an already-lost position is still the worst move on the board.
		const mateScore = Math.abs(evalAfter) >= 19;
		const stillDecided =
			!mateScore &&
			((before >= DECIDED && after >= DECIDED) ||
				(before <= -DECIDED && after <= -DECIDED));
		const severity = this.lossSeverity(centipawnLoss);
		const capped = stillDecided
			? this.minSeverity(severity, 'INACCURACY')
			: severity;
		// Only the engine's own first choice can be brilliant or great: a move
		// that lost centipawns is already judged by the buckets above.
		if (capped !== 'BEST') return capped;
		const playedBest =
			!!evidence.playedUci &&
			!!evidence.bestMove &&
			evidence.playedUci === evidence.bestMove;
		if (!playedBest) return capped;

		// A sound sacrifice: material given up, and still not worse afterwards.
		const materialGiven = -(evidence.materialDelta ?? 0);
		if (materialGiven >= 2 && after >= -0.5) return 'BRILLIANT';

		// The only move that keeps the game: the runner-up is at least a pawn
		// worse, and the position was not already decided before the move.
		const runnerUp = this.runnerUpCost(evidence.second, evalBefore, mover);
		if (Math.abs(before) <= DECIDED && runnerUp >= 100) return 'GREAT';

		return capped;
	}

	/**
	 * How much worse the engine's runner-up line is for the mover, in
	 * centipawns. Mate scores are clamped to ±2000 so they compare with cp.
	 */
	private runnerUpCost(
		second: { cp?: number; mate?: number } | undefined,
		evalBefore: number,
		mover: 'w' | 'b',
	): number {
		if (!second || (second.cp === undefined && second.mate === undefined)) {
			return 0;
		}
		const sign = mover === 'w' ? 1 : -1;
		const best = Math.round(evalBefore * sign * 100);
		const runnerUp =
			second.mate !== undefined
				? second.mate > 0
					? 2000
					: -2000
				: (second.cp ?? 0);
		return Math.max(0, best - runnerUp);
	}

	/**
	 * Net material change for the mover, in pawns, from the board before and
	 * after the move. Captures and promotions are included, so a sacrifice is a
	 * negative number. The FEN gives all the evidence; no extra board read.
	 */
	private materialDelta(
		fenBefore: string,
		fenAfter: string,
		mover: 'w' | 'b',
	): number {
		const value: Record<string, number> = {
			p: 1,
			n: 3,
			b: 3,
			r: 5,
			q: 9,
			k: 0,
		};
		const whiteScore = (fen: string): number => {
			let total = 0;
			for (const piece of fen.split(' ')[0]) {
				const lower = piece.toLowerCase();
				const points = value[lower];
				if (!points) continue;
				total += piece === lower ? -points : points;
			}
			return total;
		};
		const delta = whiteScore(fenAfter) - whiteScore(fenBefore);
		return mover === 'w' ? delta : -delta;
	}

	/** Plain centipawn-loss buckets, before any position context. */
	private lossSeverity(centipawnLoss: number): MoveClassification {
		if (centipawnLoss < 10) return 'BEST';
		if (centipawnLoss < 25) return 'EXCELLENT';
		if (centipawnLoss < 50) return 'GOOD';
		if (centipawnLoss < 100) return 'INACCURACY';
		if (centipawnLoss < 250) return 'MISTAKE';
		return 'BLUNDER';
	}

	/** The less severe of two classifications. */
	private minSeverity(
		a: MoveClassification,
		b: MoveClassification,
	): MoveClassification {
		const order: MoveClassification[] = [
			'BEST',
			'GREAT',
			'BRILLIANT',
			'EXCELLENT',
			'GOOD',
			'INACCURACY',
			'MISTAKE',
			'BLUNDER',
		];
		return order.indexOf(a) <= order.indexOf(b) ? a : b;
	}

	/**
	 * White's expected score (win percentage, 0–100) for a white-centric pawn
	 * evaluation. Logistic mapping, clamped to ±20 pawns so mate scores stay
	 * finite.
	 */
	winPercent(whitePawns: number): number {
		return winPercent(whitePawns);
	}

	/**
	 * Per-color accuracy (0–100) from the win-probability lost on each move.
	 *
	 * The decay curve is Lichess's published accuracy curve
	 * (`103.1668 * exp(-0.04354 * x) - 3.1669`); its input is a drop in **win
	 * percentage points**, not raw centipawns. Feeding it centipawn loss — as an
	 * earlier version did — turns one 4.5-pawn blunder into a single-digit
	 * accuracy for the whole game. Each move's accuracy is clamped, then the
	 * color's score is the mean of its moves.
	 */
	/**
	 * Estimated rating (see `analysis-rating.ts` and `docs/accuracy.md`) from
	 * one colour's centipawn losses in this run. Null when the colour played
	 * too few moves for an estimate to mean anything.
	 */
	computeRating(moves: MoveEval[], color: 'w' | 'b'): number | null {
		const losses = moves
			.filter((_, i) => (i % 2 === 0) === (color === 'w'))
			.map((move) => move.centipawnLoss);
		return analysisRating(losses);
	}

	computeAccuracy(moves: MoveEval[], color: 'w' | 'b'): number {
		const relevant = moves.filter(
			(_, i) => (i % 2 === 0) === (color === 'w'),
		);
		if (relevant.length === 0) return 100;
		const sum = relevant.reduce((total, move) => {
			return total + accuracyForMove(move.evalBefore, move.evalAfter);
		}, 0);
		return Math.round((sum / relevant.length) * 10) / 10;
	}

	/**
	 * Evaluate every distinct position once, using the whole engine pool.
	 *
	 * Positions are independent, so waiting for one search to finish before
	 * starting the next left every worker but one idle. Batches are bounded by
	 * the pool size (the queue would otherwise grow one batch per ply) and the
	 * abort signal is checked between batches, so a cancel lands within one
	 * search rather than at the end of the game. A repeated position (threefold
	 * repetition, shuffling) is searched only once.
	 */
	private async evaluatePositions(
		fens: string[],
		depth: number,
		skipCache = false,
		signal?: AbortSignal,
		onProgress?: (done: number) => void,
		multiPv = 1,
	): Promise<Map<string, EngineEvaluation & { fromCache?: boolean }>> {
		// Key by the position, not the full FEN: a repetition has the same board,
		// side, castling and en-passant state but a different move counter. The
		// fifty-move counter is kept once it is close enough to matter for a draw.
		const positions = new Map<string, string>();
		for (const fen of fens) positions.set(this.positionKey(fen), fen);
		const unique = [...positions.entries()];
		const evaluations = new Map<
			string,
			EngineEvaluation & { fromCache?: boolean }
		>();
		const parallelism = Math.max(1, this.stockfish.getWorkerCount());

		for (let start = 0; start < unique.length; start += parallelism) {
			if (signal?.aborted) throw new AnalysisCancelledError();
			const batch = unique.slice(start, start + parallelism);
			const results = await Promise.all(
				batch.map(([, fen]) =>
					this.evaluateCached(fen, depth, skipCache, multiPv),
				),
			);
			batch.forEach(([key], i) => evaluations.set(key, results[i]));

			// Progress is the longest prefix of plies whose two positions are both
			// known; positions are evaluated in first-use order, so this never
			// jumps ahead of a position the graph would need.
			let done = 0;
			for (let ply = 0; ply < fens.length - 1; ply++) {
				if (
					!evaluations.has(this.positionKey(fens[ply])) ||
					!evaluations.has(this.positionKey(fens[ply + 1]))
				) {
					break;
				}
				done = ply + 1;
			}
			onProgress?.(done);
			if (signal?.aborted) throw new AnalysisCancelledError();
		}

		onProgress?.(fens.length - 1);
		return evaluations;
	}

	/**
	 * Search key for a FEN: board, side, castling and en passant decide the
	 * position. The fullmove number never changes an evaluation; the halfmove
	 * clock only matters near the fifty-move draw, so it is included from 80.
	 */
	private positionKey(fen: string): string {
		const parts = fen.split(' ');
		if (parts.length < 6) return fen;
		const halfmove = Number(parts[4]);
		const clock =
			Number.isFinite(halfmove) && halfmove >= 80 ? parts[4] : '0';
		return `${parts[0]} ${parts[1]} ${parts[2]} ${parts[3]} ${clock}`;
	}

	/** Engine build identity used to key cached evaluations. */
	private engineVersion(): string {
		return this.stockfish.getEngineName() ?? 'unknown';
	}

	/**
	 * Delete cached evaluations older than `maxAgeDays` (the analysis cache has
	 * no natural bound otherwise: every run adds ~2 rows per ply). Runs nightly
	 * via `EvalCacheMaintenanceService`; returns the number of rows removed.
	 */
	async pruneEvalCache(maxAgeDays = 90): Promise<number> {
		const cutoff = new Date(Date.now() - maxAgeDays * 24 * 60 * 60_000);
		const { count } = await this.prisma.evalCache.deleteMany({
			where: { createdAt: { lt: cutoff } },
		});
		return count;
	}

	/**
	 * Evaluate with EvalCache lookup. Cached rows store side-to-move cp/mate
	 * exactly as Stockfish reported them, keyed by engine build so an upgrade
	 * cannot serve an old build's score inside a new run.
	 *
	 * `multiPv` is part of the request: a row searched with one line cannot
	 * answer "what was the runner-up?", so a two-line request re-searches and
	 * upgrades it. A one-line request accepts any row, including an upgraded
	 * one, and simply ignores the extra line.
	 */
	private async evaluateCached(
		fen: string,
		depth: number,
		skipCache = false,
		multiPv = 1,
	): Promise<EngineEvaluation & { fromCache?: boolean }> {
		const engineVersion = this.engineVersion();
		if (!skipCache) {
			try {
				const cached = await this.prisma.evalCache.findUnique({
					where: {
						fen_depth_engineVersion: { fen, depth, engineVersion },
					},
				});
				if (cached && cached.multiPv >= multiPv) {
					const lines: EngineLine[] = [
						{
							multipv: 1,
							...(cached.cp !== null ? { cp: cached.cp } : {}),
							...(cached.mate !== null ? { mate: cached.mate } : {}),
							...(cached.bestMove
								? { move: cached.bestMove }
								: {}),
							...(cached.pv
								? { pv: cached.pv.split(' ') }
								: {}),
						},
					];
					if (cached.secondCp !== null || cached.secondMate !== null) {
						lines.push({
							multipv: 2,
							...(cached.secondCp !== null
								? { cp: cached.secondCp }
								: {}),
							...(cached.secondMate !== null
								? { mate: cached.secondMate }
								: {}),
							...(cached.secondBest
								? { move: cached.secondBest }
								: {}),
						});
					}
					return {
						depth,
						cp: cached.cp ?? undefined,
						mate: cached.mate ?? undefined,
						bestMove: cached.bestMove ?? undefined,
						pv: cached.pv ? cached.pv.split(' ') : undefined,
						lines,
						multiPv: cached.multiPv,
						secondBest: cached.secondBest ?? undefined,
						secondCp: cached.secondCp ?? undefined,
						secondMate: cached.secondMate ?? undefined,
						fromCache: true,
					};
				}
			} catch (err) {
				// Cache is best-effort — a DB blip must not fail analysis.
				this.logger.warn(
					`EvalCache lookup failed: ${(err as Error).message}`,
				);
			}
		}

		const fresh = await this.stockfish.evaluate({ fen, depth, multiPv });
		const second = fresh.lines?.find((line) => line.multipv === 2);

		try {
			await this.prisma.evalCache.upsert({
				where: {
					fen_depth_engineVersion: { fen, depth, engineVersion },
				},
				create: {
					fen,
					depth,
					engineVersion,
					cp: fresh.cp,
					mate: fresh.mate,
					bestMove: fresh.bestMove,
					pv: fresh.pv?.join(' '),
					multiPv,
					secondBest: second?.move,
					secondCp: second?.cp,
					secondMate: second?.mate,
				},
				update: {
					cp: fresh.cp,
					mate: fresh.mate,
					bestMove: fresh.bestMove,
					pv: fresh.pv?.join(' '),
					multiPv,
					secondBest: second?.move,
					secondCp: second?.cp,
					secondMate: second?.mate,
				},
			});
		} catch (err) {
			this.logger.warn(
				`EvalCache store failed: ${(err as Error).message}`,
			);
		}
		return {
			...fresh,
			multiPv,
			secondBest: second?.move,
			secondCp: second?.cp,
			secondMate: second?.mate,
		};
	}

	/** Extract SAN move list from a PGN string. */
	sanFromPgn(pgn: string): string[] {
		const chess = new Chess();
		chess.loadPgn(pgn);
		return chess.history();
	}
}
