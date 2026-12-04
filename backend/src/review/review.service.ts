import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Chess } from 'chess.js';
import { PrismaService } from '../prisma/prisma.service';
import { EngineService } from '../engine/engine.service';
import { positionKey } from '../common/position-key';
import {
  playerColorFor,
  selectReviewCandidates,
  type AnalysedMove,
} from './review-cards';
import { schedule } from './review-schedule';
import {
  MAX_HINT_LEVEL,
  bestMoveSan,
  pvSan,
  reviewHint,
  type ReviewHint,
} from './review-hint';

/** Depth used to judge a move that is not the stored answer. */
export const JUDGE_DEPTH = 12;
/** A move this close to the stored answer's score also counts as a pass. */
export const JUDGE_TOLERANCE_CP = 30;
const DEFAULT_DUE_TAKE = 20;
const MAX_DUE_TAKE = 50;

interface CardRow {
  id: string;
  userId: string;
  moveAnalysisId: string | null;
  fenBefore: string;
  bestMove: string;
  pv: string | null;
  dueAt: Date;
  interval: number;
  ease: number;
  lapses: number;
  reps: number;
  hintLevel: number;
}

/** A due card as the client sees it: never the answer. */
export interface DueReviewCard {
  id: string;
  fenBefore: string;
  sideToMove: 'w' | 'b';
  dueAt: Date;
  interval: number;
  ease: number;
  lapses: number;
  reps: number;
  hintLevel: number;
  source: 'game' | 'repertoire';
  /** The game the position came from, when it came from one. */
  gameId: string | null;
  san: string | null;
  ply: number | null;
  classification: string | null;
}

export interface DueReviewQueue {
  data: DueReviewCard[];
  /** Cards due right now, not just the page size. */
  total: number;
}

export interface ReviewAttemptOutcome {
  correct: boolean;
  expected: { uci: string; san: string | null };
  /** Stored engine line in SAN, revealed only after the attempt. */
  pv: string[];
  interval: number;
  ease: number;
  lapses: number;
  reps: number;
  dueAt: Date;
}

@Injectable()
export class ReviewService {
  private readonly logger = new Logger(ReviewService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: EngineService,
  ) {}

  /**
   * Create cards from a completed analysis. Best effort: the caller must never
   * fail a run because of it, and a cancelled/failed run never reaches here.
   */
  async captureFromAnalysis(analysisId: string): Promise<number> {
    const analysis = await this.prisma.gameAnalysis.findUnique({
      where: { id: analysisId },
      include: {
        game: { include: { account: true } },
        moves: { orderBy: { ply: 'asc' } },
      },
    });
    if (!analysis || analysis.status !== 'COMPLETED') return 0;
    // A bot build analyses a rival's public games from the bot archive. Those
    // positions are not the player's repertoire, so they never become cards.
    if (analysis.origin !== 'GAME') return 0;
    const game = analysis.game;
    const color = playerColorFor(game, game.account.username);
    if (!color) return 0;

    const existing = await this.prisma.reviewCard.findMany({
      where: { userId: analysis.userId },
      select: { positionKey: true },
    });
    const seen = existing.map((card) => card.positionKey);
    const moves: AnalysedMove[] = analysis.moves.map((move) => ({
      id: move.id,
      ply: move.ply,
      san: move.san,
      bestMove: move.bestMove,
      pv: move.pv,
      fenBefore: move.fenBefore,
      evalBefore: move.evalBefore,
      centipawnLoss: move.centipawnLoss,
      classification: move.classification,
    }));
    const candidates = selectReviewCandidates(moves, color, seen);
    if (candidates.length === 0) return 0;

    const now = new Date();
    const created = await this.prisma.reviewCard.createMany({
      data: candidates.map((candidate) => ({
        userId: analysis.userId,
        moveAnalysisId: candidate.moveAnalysisId,
        fenBefore: candidate.fenBefore,
        positionKey: positionKey(candidate.fenBefore),
        bestMove: candidate.bestMove,
        pv: candidate.pv,
        dueAt: now,
      })),
      skipDuplicates: true,
    });
    if (created.count > 0) {
      this.logger.log(
        `Created ${created.count} review card(s) for user ${analysis.userId}`,
      );
    }
    return created.count;
  }

  /** Cards due now, oldest first, with the answer withheld. */
  async due(userId: string, take = DEFAULT_DUE_TAKE): Promise<DueReviewQueue> {
    const now = new Date();
    const where = { userId, dueAt: { lte: now } };
    const limit = Math.min(Math.max(Math.trunc(take) || DEFAULT_DUE_TAKE, 1), MAX_DUE_TAKE);
    const [rows, total] = await Promise.all([
      this.prisma.reviewCard.findMany({
        where,
        orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
        take: limit,
        include: {
          moveAnalysis: {
            select: {
              ply: true,
              san: true,
              classification: true,
              analysis: { select: { gameId: true } },
            },
          },
        },
      }),
      this.prisma.reviewCard.count({ where }),
    ]);

    return {
      data: rows.map((row) => ({
        id: row.id,
        fenBefore: row.fenBefore,
        sideToMove: row.fenBefore.split(' ')[1] === 'b' ? 'b' : 'w',
        dueAt: row.dueAt,
        interval: row.interval,
        ease: row.ease,
        lapses: row.lapses,
        reps: row.reps,
        hintLevel: row.hintLevel,
        source: row.moveAnalysisId ? 'game' : 'repertoire',
        gameId: row.moveAnalysis?.analysis.gameId ?? null,
        san: row.moveAnalysis?.san ?? null,
        ply: row.moveAnalysis?.ply ?? null,
        classification: row.moveAnalysis?.classification ?? null,
      })),
      total,
    };
  }

  /**
   * Judge one move for a card. The stored answer passes exactly; any other
   * legal move passes when its cached evaluation is within
   * `JUDGE_TOLERANCE_CP` of the answer's. Scheduling follows SM-2.
   */
  async attempt(
    userId: string,
    cardId: string,
    input: { fen: string; move: string },
  ): Promise<ReviewAttemptOutcome> {
    const card = await this.load(userId, cardId);
    if (positionKey(input.fen) !== positionKey(card.fenBefore)) {
      throw new BadRequestException(
        'That position is not the one this card reviews',
      );
    }
    const chess = new Chess(card.fenBefore);
    const played = this.applyUci(chess, input.move);
    if (!played) {
      throw new BadRequestException('That move is not legal in this position');
    }

    const uci = `${played.from}${played.to}${played.promotion ?? ''}`;
    let correct = uci === card.bestMove;
    if (!correct) {
      // A forced mate for the mover is never a pass for anything else.
      correct = await this.withinTolerance(card, uci);
    }

    const next = schedule(card, correct);
    await this.prisma.reviewCard.update({
      where: { id: card.id },
      data: {
        dueAt: next.dueAt,
        interval: next.interval,
        ease: next.ease,
        lapses: next.lapses,
        reps: next.reps,
        hintLevel: 0,
      },
    });

    return {
      correct,
      expected: {
        uci: card.bestMove,
        san: bestMoveSan(card.fenBefore, card.bestMove),
      },
      pv: pvSan(card.fenBefore, card.pv),
      interval: next.interval,
      ease: next.ease,
      lapses: next.lapses,
      reps: next.reps,
      dueAt: next.dueAt,
    };
  }

  /** Reveal the next hint level; the level resets on every attempt. */
  async hint(userId: string, cardId: string): Promise<ReviewHint> {
    const card = await this.load(userId, cardId);
    if (card.hintLevel >= MAX_HINT_LEVEL) {
      throw new BadRequestException('No further hints for this card');
    }
    const level = card.hintLevel + 1;
    const hint = reviewHint(card.fenBefore, card.bestMove, level);
    await this.prisma.reviewCard.update({
      where: { id: card.id },
      data: { hintLevel: level },
    });
    return hint;
  }

  private async withinTolerance(card: CardRow, uci: string): Promise<boolean> {
    const best = await this.engine.scoreMove(
      card.fenBefore,
      card.bestMove,
      JUDGE_DEPTH,
    );
    const candidate = await this.engine.scoreMove(
      card.fenBefore,
      uci,
      JUDGE_DEPTH,
    );
    if (best === null || candidate === null) return false;
    // A mating answer that the candidate does not reach is not a pass.
    if (best >= 2000) return candidate >= 2000;
    return candidate >= best - JUDGE_TOLERANCE_CP;
  }

  private applyUci(
    chess: Chess,
    uci: string,
  ): { from: string; to: string; promotion?: string } | null {
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return null;
    try {
      const move = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined,
      });
      return move ?? null;
    } catch {
      return null;
    }
  }

  private async load(userId: string, cardId: string): Promise<CardRow> {
    const card = await this.prisma.reviewCard.findUnique({
      where: { id: cardId },
    });
    if (!card) throw new NotFoundException(`Review card ${cardId} not found`);
    if (card.userId !== userId) {
      throw new ForbiddenException('Cross-user access is not allowed');
    }
    return card as CardRow;
  }
}
