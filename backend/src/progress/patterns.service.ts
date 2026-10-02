import { Injectable } from '@nestjs/common';
import { Chess } from 'chess.js';
import { PrismaService } from '../prisma/prisma.service';

export type GamePhase = 'opening' | 'middlegame' | 'endgame';

export interface BlunderSquare {
  square: string;
  count: number;
}

export interface PhaseProfile {
  phase: GamePhase;
  moves: number;
  avgCentipawnLoss: number;
  blunderRate: number;
}

export interface OpeningRow {
  name: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number | null;
  avgAccuracy: number | null;
}

export interface PatternReport {
  gamesAnalyzed: number;
  blunderSquares: BlunderSquare[];
  phaseProfile: PhaseProfile[];
  openings: OpeningRow[];
}

/** Ply ranges per phase (opening <20, middlegame 20–59, endgame 60+). */
export function phaseOfPly(ply: number): GamePhase {
  if (ply < 20) return 'opening';
  if (ply < 60) return 'middlegame';
  return 'endgame';
}

@Injectable()
export class PatternsService {
  constructor(private readonly prisma: PrismaService) {}

  async report(userId: string): Promise<PatternReport> {
    const accounts = await this.prisma.platformAccount.findMany({
      where: { userId },
      select: { username: true },
    });
    const usernames = new Set(accounts.map((a) => a.username.toLowerCase()));

    const games = await this.prisma.game.findMany({
      where: { account: { userId } },
      include: {
        analysis: { include: { moves: true } },
      },
    });

    const analyzed = games.filter((g) => g.analysis);
    const squareCounts = new Map<string, number>();
    const phaseStats: Record<GamePhase, { loss: number; moves: number; blunders: number }> = {
      opening: { loss: 0, moves: 0, blunders: 0 },
      middlegame: { loss: 0, moves: 0, blunders: 0 },
      endgame: { loss: 0, moves: 0, blunders: 0 },
    };
    const openingStats = new Map<
      string,
      { games: number; wins: number; draws: number; losses: number; acc: number[] }
    >();

    for (const game of analyzed) {
      const color = this.userColor(game, usernames);
      const moves = game.analysis!.moves.filter((m) =>
        color === null ? true : (m.ply % 2 === 0) === (color === 'w'),
      );

      for (const move of moves) {
        const phase = phaseOfPly(move.ply);
        const stat = phaseStats[phase];
        stat.loss += move.centipawnLoss;
        stat.moves++;
        if (move.classification === 'BLUNDER') {
          stat.blunders++;
          const square = destinationSquare(move.fenBefore, move.san);
          if (square) squareCounts.set(square, (squareCounts.get(square) ?? 0) + 1);
        }
      }

      const key = game.openingName ?? 'Unknown opening';
      const entry = openingStats.get(key) ?? { games: 0, wins: 0, draws: 0, losses: 0, acc: [] };
      entry.games++;
      if (game.result === 'WIN') entry.wins++;
      else if (game.result === 'DRAW') entry.draws++;
      else if (game.result === 'LOSS') entry.losses++;
      const accuracy =
        color === 'b' ? game.analysis!.accuracyBlack : game.analysis!.accuracyWhite;
      if (accuracy !== null && accuracy !== undefined) entry.acc.push(accuracy);
      openingStats.set(key, entry);
    }

    return {
      gamesAnalyzed: analyzed.length,
      blunderSquares: [...squareCounts.entries()]
        .map(([square, count]) => ({ square, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8),
      phaseProfile: (Object.keys(phaseStats) as GamePhase[]).map((phase) => {
        const s = phaseStats[phase];
        return {
          phase,
          moves: s.moves,
          avgCentipawnLoss: s.moves ? Math.round((s.loss / s.moves) * 10) / 10 : 0,
          blunderRate: s.moves ? Math.round((s.blunders / s.moves) * 1000) / 10 : 0,
        };
      }),
      openings: [...openingStats.entries()]
        .map(([name, s]) => {
          const decisive = s.wins + s.losses;
          return {
            name,
            games: s.games,
            wins: s.wins,
            draws: s.draws,
            losses: s.losses,
            winRate: decisive ? Math.round((s.wins / decisive) * 1000) / 10 : null,
            avgAccuracy: s.acc.length
              ? Math.round((s.acc.reduce((a, b) => a + b, 0) / s.acc.length) * 10) / 10
              : null,
          };
        })
        .sort((a, b) => b.games - a.games)
        .slice(0, 20),
    };
  }

  /** 'w' | 'b' if the user can be matched to a side, else null (use all moves). */
  userColor(
    game: { whiteUsername?: string | null; blackUsername?: string | null },
    usernames: Set<string>,
  ): 'w' | 'b' | null {
    const lowered = new Set([...usernames].map((u) => u.toLowerCase()));
    if (game.whiteUsername && lowered.has(game.whiteUsername.toLowerCase())) return 'w';
    if (game.blackUsername && lowered.has(game.blackUsername.toLowerCase())) return 'b';
    return null;
  }
}

/** Destination square of the played move, via chess.js replay. */
export function destinationSquare(fenBefore: string, san: string): string | null {
  try {
    const chess = new Chess(fenBefore);
    return chess.move(san).to;
  } catch {
    return null;
  }
}
