import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { positionKey } from '../common/position-key';
import {
  MAX_REPERTOIRE_GAMES,
  aggregateRepertoire,
  type RepertoireGame,
  type RepertoireReport,
} from './repertoire';

export interface TrainedNode {
  id: string;
  color: string;
  fen: string;
  san: string;
  source: 'ENGINE' | 'BEST_SCORING';
}

export interface RepertoirePayload extends RepertoireReport {
  /** Recommendation nodes stored by the last build. */
  trained: TrainedNode[];
  built: boolean;
}

export interface RepertoireBuildResult {
  games: number;
  analyzed: number;
  /** Repeated deviations found in this pass. */
  deviations: number;
  /** Recommendation nodes stored. */
  nodes: number;
  /** Review cards created by this build (existing ones are kept). */
  cards: number;
}

@Injectable()
export class RepertoireService {
  private readonly logger = new Logger(RepertoireService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * The report is computed from the archive on read, with the same pure
   * aggregation `build` uses, so a reader never sees a stale stored summary.
   * The stored nodes are listed beside it as the current training set.
   */
  async report(userId: string): Promise<RepertoirePayload> {
    const { games, usernames } = await this.load(userId);
    const report = aggregateRepertoire(games, usernames);
    const trained = await this.prisma.repertoireNode.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
      select: { id: true, color: true, fen: true, san: true, source: true },
    });
    return { ...report, trained, built: trained.length > 0 };
  }

  /**
   * Rebuild the repertoire: store one node per repeated deviation and create a
   * review card for each, through the same queue as a game's own mistakes.
   * Idempotent: the user's nodes are replaced, and an existing card for the
   * same position is kept instead of duplicated.
   */
  async build(userId: string): Promise<RepertoireBuildResult> {
    const { games, usernames } = await this.load(userId);
    const report = aggregateRepertoire(games, usernames);

    const nodes = report.deviations
      .filter((deviation) => deviation.replacement && deviation.replacementSan)
      .map((deviation) => ({
        userId,
        color: deviation.color,
        fen: deviation.fen,
        san: deviation.replacementSan!,
        source:
          deviation.source === 'engine'
            ? ('ENGINE' as const)
            : ('BEST_SCORING' as const),
      }));

    await this.prisma.repertoireNode.deleteMany({ where: { userId } });
    if (nodes.length > 0) {
      await this.prisma.repertoireNode.createMany({
        data: nodes,
        skipDuplicates: true,
      });
    }

    const stored = await this.prisma.repertoireNode.findMany({
      where: { userId },
      select: { id: true, color: true, fen: true },
    });
    const idByKey = new Map(
      stored.map((node) => [`${node.color}:${positionKey(node.fen)}`, node.id]),
    );

    const existingCards = await this.prisma.reviewCard.findMany({
      where: { userId },
      select: { positionKey: true },
    });
    const seen = new Set(existingCards.map((card) => card.positionKey));
    const now = new Date();
    const cards: {
      userId: string;
      repertoireNodeId: string | null;
      fenBefore: string;
      positionKey: string;
      bestMove: string;
      pv: null;
      dueAt: Date;
    }[] = [];
    for (const deviation of report.deviations) {
      if (!deviation.replacement || !deviation.replacementSan) continue;
      const key = positionKey(deviation.fen);
      if (seen.has(key)) continue;
      seen.add(key);
      cards.push({
        userId,
        repertoireNodeId: idByKey.get(`${deviation.color}:${key}`) ?? null,
        fenBefore: deviation.fen,
        positionKey: key,
        bestMove: deviation.replacement,
        pv: null,
        dueAt: now,
      });
    }

    const created =
      cards.length > 0
        ? await this.prisma.reviewCard.createMany({
            data: cards,
            skipDuplicates: true,
          })
        : { count: 0 };

    this.logger.log(
      `Repertoire for ${userId}: ${report.deviations.length} deviation(s), ` +
        `${stored.length} node(s), ${created.count} new card(s)`,
    );

    return {
      games: report.games,
      analyzed: report.analyzed,
      deviations: report.deviations.length,
      nodes: stored.length,
      cards: created.count,
    };
  }

  /** The user's games, with their analysis, and the names to attribute them to. */
  private async load(userId: string) {
    const accounts = await this.prisma.platformAccount.findMany({
      where: { userId, purpose: 'SYNCED' },
      select: { username: true },
    });
    const usernames = new Set(
      accounts.map((account) => account.username.trim().toLowerCase()),
    );
    const games = await this.prisma.game.findMany({
      where: { account: { userId, purpose: 'SYNCED' } },
      orderBy: [{ playedAt: 'desc' }, { id: 'desc' }],
      take: MAX_REPERTOIRE_GAMES,
      select: {
        id: true,
        pgn: true,
        result: true,
        whiteUsername: true,
        blackUsername: true,
        analysis: {
          select: {
            moves: {
              orderBy: { ply: 'asc' },
              select: {
                ply: true,
                san: true,
                fenBefore: true,
                bestMove: true,
                playedUci: true,
                centipawnLoss: true,
                classification: true,
                evalAfter: true,
              },
            },
          },
        },
      },
    });
    const mapped: RepertoireGame[] = games.map((game) => ({
      id: game.id,
      pgn: game.pgn,
      result: game.result,
      whiteUsername: game.whiteUsername,
      blackUsername: game.blackUsername,
      moves: (game.analysis?.moves ?? []).map((move) => ({
        ply: move.ply,
        san: move.san,
        fenBefore: move.fenBefore,
        bestMove: move.bestMove,
        playedUci: move.playedUci,
        centipawnLoss: move.centipawnLoss,
        classification: move.classification,
        evalAfter: move.evalAfter,
      })),
    }));
    return { games: mapped, usernames };
  }
}
