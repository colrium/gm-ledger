import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Chess } from 'chess.js';
import { PrismaService } from '../prisma/prisma.service';
import { EngineService } from '../engine/engine.service';
import { toUsernameSet } from '../progress/user-color';
import {
  conversionRate,
  judgeEndgame,
  qualifies,
  type EndgameKind,
} from './endgames';

/** Newest analysed games scanned for a drill. */
const SCAN_GAMES = 40;
/** Plies from here on count as an endgame, matching the progress phases. */
const ENDGAME_PLY = 60;
/** Engine depth for a drill judgement: fast and enough to see a result. */
export const ENDGAME_DEPTH = 12;

export interface EndgameDrill {
  gameId: string;
  ply: number;
  kind: EndgameKind;
  fen: string;
  playerColor: 'w' | 'b';
  /** Player-perspective evaluation in pawns before their move. */
  evalBeforePawns: number;
  opening: string | null;
  playedAt: string | null;
  opponent: string | null;
  result: string | null;
}

export interface EndgameAttemptResult {
  verdict: 'converted' | 'held' | 'failed';
  converted: boolean;
  kind: EndgameKind;
  /** Player-perspective score after the guess, in pawns. */
  scorePawns: number;
  /** The stored game move, so the player can compare their idea with theirs. */
  playedSan: string | null;
  /** The engine's own best reply, revealed after the attempt. */
  bestSan: string | null;
  message: string;
}

export interface EndgameStats {
  attempts: number;
  converted: number;
  rate: number | null;
  byKind: {
    kind: EndgameKind;
    attempts: number;
    converted: number;
    rate: number | null;
  }[];
}

const isKind = (value: unknown): value is EndgameKind =>
  value === 'win' || value === 'draw';

@Injectable()
export class EndgamesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: EngineService,
  ) {}

  /**
   * The newest qualifying position of the asked kind the player has not
   * attempted yet. A missing kind sample falls back to the other kind rather
   * than telling a player with no winning endgame that there is nothing.
   */
  async next(userId: string, kind: EndgameKind): Promise<EndgameDrill> {
    const tried = new Set(
      (
        await this.prisma.endgameAttempt.findMany({
          where: { userId },
          orderBy: { createdAt: 'desc' },
          take: 200,
          select: { gameId: true, ply: true },
        })
      ).map((row) => `${row.gameId}:${row.ply}`),
    );

    const candidates = await this.loadCandidates(userId);
    const preferred = candidates.filter((row) => row.kind === kind);
    const fallback = candidates.filter((row) => row.kind !== kind);
    const drill =
      preferred.find((row) => !tried.has(`${row.gameId}:${row.ply}`)) ??
      preferred[0] ??
      fallback.find((row) => !tried.has(`${row.gameId}:${row.ply}`)) ??
      fallback[0];

    if (!drill) {
      throw new NotFoundException(
        'No endgame position is stored yet. Analyse a game that reached an endgame.',
      );
    }
    return drill;
  }

  /**
   * Judge one guessed move. Legality is chess.js; the score is the engine's.
   * A guess that holds the win (or the draw) passes, which is what the drill
   * practices. The stored game move and the engine's best move are revealed
   * only in the result.
   */
  async attempt(
    userId: string,
    input: { gameId: string; ply: number; kind: EndgameKind; move: string },
  ): Promise<EndgameAttemptResult> {
    if (!isKind(input.kind)) {
      throw new BadRequestException('kind must be "win" or "draw"');
    }
    const row = await this.findMove(userId, input.gameId, input.ply);
    const chess = new Chess(row.fenBefore);
    let uci: string;
    try {
      const played = chess.move(input.move);
      if (!played) throw new Error('illegal');
      uci = `${played.from}${played.to}${played.promotion ?? ''}`;
    } catch {
      throw new BadRequestException('That move is not legal in this position');
    }

    const scoreCp = await this.engine.scoreMove(row.fenBefore, uci, ENDGAME_DEPTH);
    if (scoreCp === null) {
      throw new BadRequestException('That move could not be judged');
    }

    const verdict = judgeEndgame({ kind: input.kind, scoreCp });
    await this.prisma.endgameAttempt.create({
      data: {
        userId,
        gameId: input.gameId,
        ply: input.ply,
        kind: input.kind,
        result: verdict.converted ? 'converted' : 'failed',
        scoreCp,
      },
    });

    // The engine's best reply, for the comparison line. Best-effort.
    let bestSan: string | null = null;
    try {
      const best = await this.engine.evaluateFen(row.fenBefore, ENDGAME_DEPTH);
      if (best.bestMove) {
        const probe = new Chess(row.fenBefore);
        const move = probe.move({
          from: best.bestMove.slice(0, 2),
          to: best.bestMove.slice(2, 4),
          promotion: best.bestMove.length > 4 ? 'q' : undefined,
        });
        bestSan = move?.san ?? null;
      }
    } catch {
      bestSan = null;
    }

    const scorePawns = Math.round((scoreCp / 100) * 10) / 10;
    return {
      verdict: verdict.outcome,
      converted: verdict.converted,
      kind: input.kind,
      scorePawns,
      playedSan: row.san,
      bestSan,
      message:
        verdict.outcome === 'failed'
          ? input.kind === 'win'
            ? `That gives the win away (${scorePawns.toFixed(1)}). Keep at least +${(
                verdict.targetCp / 100
              ).toFixed(1)}.`
            : `That loses the draw (${scorePawns.toFixed(1)}). Stay within 0.8.`
          : verdict.outcome === 'converted'
            ? `Converted: ${scorePawns.toFixed(1)} keeps the win.`
            : `Held: ${scorePawns.toFixed(1)} stays inside the drawing band.`,
    };
  }

  async stats(userId: string): Promise<EndgameStats> {
    const rows = await this.prisma.endgameAttempt.findMany({
      where: { userId },
      select: { kind: true, result: true },
    });
    const all = conversionRate(rows);
    return {
      attempts: all.attempts,
      converted: all.converted,
      rate: all.rate,
      byKind: (['win', 'draw'] as EndgameKind[]).map((kind) => ({
        kind,
        ...conversionRate(rows, kind),
      })),
    };
  }

  /** Load the player's endgame moves and keep the drill-worthy ones. */
  private async loadCandidates(userId: string): Promise<EndgameDrill[]> {
    const [accounts, games] = await Promise.all([
      this.prisma.platformAccount.findMany({
        where: { userId, purpose: 'SYNCED' },
        select: { username: true },
      }),
      this.prisma.game.findMany({
        where: {
          account: { userId, purpose: 'SYNCED' },
          analysis: { is: { status: 'COMPLETED' } },
        },
        orderBy: [{ playedAt: 'desc' }, { id: 'desc' }],
        take: SCAN_GAMES,
        select: {
          id: true,
          playedAt: true,
          openingName: true,
          result: true,
          whiteUsername: true,
          blackUsername: true,
          analysis: {
            select: {
              moves: {
                where: { ply: { gte: ENDGAME_PLY } },
                orderBy: { ply: 'asc' },
                select: {
                  ply: true,
                  fenBefore: true,
                  evalBefore: true,
                },
              },
            },
          },
        },
      }),
    ]);

    const usernames = toUsernameSet(accounts);
    const drills: EndgameDrill[] = [];
    for (const game of games) {
      if (!game.analysis) continue;
      const white = game.whiteUsername?.trim().toLowerCase() ?? '';
      const black = game.blackUsername?.trim().toLowerCase() ?? '';
      const color = usernames.has(white) ? 'w' : usernames.has(black) ? 'b' : null;
      if (!color) continue;
      const opponent = color === 'w' ? game.blackUsername : game.whiteUsername;
      for (const move of game.analysis.moves) {
        if ((move.ply % 2 === 0 ? 'w' : 'b') !== color) continue;
        // evalBefore is white-centric pawns; flip it for Black.
        const evalBeforeCp = Math.round(
          (color === 'w' ? move.evalBefore : -move.evalBefore) * 100,
        );
        const kind: EndgameKind = qualifies('win', evalBeforeCp) ? 'win' : 'draw';
        if (!qualifies(kind, evalBeforeCp)) continue;
        if (new Chess(move.fenBefore).isGameOver()) continue;
        drills.push({
          gameId: game.id,
          ply: move.ply,
          kind,
          fen: move.fenBefore,
          playerColor: color,
          evalBeforePawns: Math.round((evalBeforeCp / 100) * 10) / 10,
          opening: game.openingName ?? null,
          playedAt: game.playedAt ? game.playedAt.toISOString() : null,
          opponent: opponent ?? null,
          result: game.result ?? null,
        });
        break; // one drill per game keeps the queue varied
      }
    }
    return drills;
  }

  private async findMove(userId: string, gameId: string, ply: number) {
    if (!Number.isInteger(ply) || ply < 0) {
      throw new BadRequestException('ply must be a non-negative integer');
    }
    const row = await this.prisma.moveAnalysis.findFirst({
      where: {
        ply,
        analysis: {
          userId,
          status: 'COMPLETED',
          gameId,
          game: { account: { userId, purpose: 'SYNCED' } },
        },
      },
      select: {
        fenBefore: true,
        san: true,
        ply: true,
        evalBefore: true,
      },
    });
    if (!row) {
      throw new NotFoundException('That endgame position is not in your archive');
    }
    return row;
  }
}
