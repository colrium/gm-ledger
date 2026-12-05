import { Injectable } from '@nestjs/common';
import { Chess } from 'chess.js';
import { PrismaService } from '../prisma/prisma.service';
import { moveAccuracy } from '../engine/accuracy';
import { analyzeTilt, type TiltGame, type TiltReport } from './tilt';
import { phaseOfPly, type GamePhase } from './phases';
import { toUsernameSet, userColor } from './user-color';

export { phaseOfPly, type GamePhase } from './phases';

export interface BlunderSquare {
  square: string;
  count: number;
  /** Up to three analyzed games the cluster came from (for a review link). */
  sampleGameIds?: string[];
}

export interface PhaseProfile {
  phase: GamePhase;
  moves: number;
  avgCentipawnLoss: number;
  blunderRate: number;
  /**
   * Mean of the same per-move accuracy the game aggregate uses. Optional so
   * older fixtures and callers that only read loss stay valid.
   */
  accuracy?: number | null;
  sampleGameIds?: string[];
}

export interface OpeningRow {
  name: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number | null;
  avgAccuracy: number | null;
  sampleGameIds?: string[];
}

export interface TimeTroubleProfile {
  /** Games in the archive, analyzed or not (result/termination is metadata). */
  games: number;
  /** Games the player lost on the clock. */
  lossesOnTime: number;
  /** Losses on time as a share of decisive losses, percent (0–100). */
  shareOfLosses: number | null;
  sampleGameIds: string[];
}

export interface AccuracyProfile {
  /** Analyzed games with a stored accuracy for the player's side. */
  games: number;
  average: number | null;
}

export interface PatternReport {
  gamesAnalyzed: number;
  /** Player's own average accuracy across analyzed games. */
  accuracy?: AccuracyProfile;
  blunderSquares: BlunderSquare[];
  phaseProfile: PhaseProfile[];
  openings: OpeningRow[];
  /** Clock losses. Optional so older callers/fixtures remain valid. */
  timeTrouble?: TimeTroubleProfile;
  /** Session and time-of-day associations. Optional for the same reason. */
  tilt?: TiltReport;
}

/** The first `limit` distinct ids, in insertion order. */
function addSample(ids: string[], id: string, limit = 3): void {
  if (ids.length < limit && !ids.includes(id)) ids.push(id);
}

/** A loss the player suffered on the clock, from result or termination text. */
export function isLossOnTime(game: {
  result?: string | null;
  endReason?: string | null;
}): boolean {
  if (game.result === 'TIMEOUT') return true;
  if (game.result !== 'LOSS') return false;
  return /time/i.test(game.endReason ?? '');
}

@Injectable()
export class PatternsService {
  constructor(private readonly prisma: PrismaService) {}

  async report(userId: string): Promise<PatternReport> {
    const [accounts, user] = await Promise.all([
      this.prisma.platformAccount.findMany({
        where: { userId, purpose: 'SYNCED' },
        select: { username: true },
      }),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { timezone: true },
      }),
    ]);
    const usernames = toUsernameSet(accounts);

    const games = await this.prisma.game.findMany({
      where: { account: { userId, purpose: 'SYNCED' } },
      include: {
        analysis: { include: { moves: true } },
      },
    });

    const analyzed = games.filter((g) => g.analysis);
    const squareCounts = new Map<string, { count: number; games: string[] }>();
    const phaseStats: Record<
      GamePhase,
      {
        loss: number;
        moves: number;
        blunders: number;
        accuracySum: number;
        games: string[];
      }
    > = {
      opening: { loss: 0, moves: 0, blunders: 0, accuracySum: 0, games: [] },
      middlegame: { loss: 0, moves: 0, blunders: 0, accuracySum: 0, games: [] },
      endgame: { loss: 0, moves: 0, blunders: 0, accuracySum: 0, games: [] },
    };
    const openingStats = new Map<
      string,
      {
        games: number;
        wins: number;
        draws: number;
        losses: number;
        acc: number[];
        sampleGameIds: string[];
      }
    >();
    const accuracies: number[] = [];
    const timeTrouble: TimeTroubleProfile = {
      games: games.length,
      lossesOnTime: 0,
      shareOfLosses: null,
      sampleGameIds: [],
    };
    let decisiveLosses = 0;

    const tiltGames: TiltGame[] = [];
    for (const game of games) {
      if (game.result === 'LOSS') decisiveLosses++;
      if (isLossOnTime(game)) {
        timeTrouble.lossesOnTime++;
        addSample(timeTrouble.sampleGameIds, game.id);
      }
      if (!game.playedAt) continue;
      const color = this.userColor(game, usernames);
      // A game the linked account did not play cannot be attributed to them.
      if (!color) continue;
      tiltGames.push({
        id: game.id,
        playedAt: game.playedAt,
        result: game.result,
        accuracy: game.analysis
          ? color === 'b'
            ? game.analysis.accuracyBlack
            : game.analysis.accuracyWhite
          : null,
      });
    }

    for (const game of analyzed) {
      const color = this.userColor(game, usernames);
      const moves = game.analysis!.moves.filter((m) =>
        color === null ? true : (m.ply % 2 === 0) === (color === 'w'),
      );

      for (const move of moves) {
        const phase = phaseOfPly(move.ply);
        const stat = phaseStats[phase];
        stat.loss += move.centipawnLoss;
        stat.accuracySum += moveAccuracy(move.evalBefore, move.evalAfter);
        stat.moves++;
        addSample(stat.games, game.id);
        if (move.classification === 'BLUNDER') {
          stat.blunders++;
          const square = destinationSquare(move.fenBefore, move.san);
          if (square) {
            const entry = squareCounts.get(square) ?? { count: 0, games: [] };
            entry.count++;
            addSample(entry.games, game.id);
            squareCounts.set(square, entry);
          }
        }
      }

      const accuracy =
        color === 'b' ? game.analysis!.accuracyBlack : game.analysis!.accuracyWhite;
      if (accuracy !== null && accuracy !== undefined) accuracies.push(accuracy);

      const key = game.openingName ?? 'Unknown opening';
      const entry = openingStats.get(key) ?? {
        games: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        acc: [],
        sampleGameIds: [],
      };
      entry.games++;
      addSample(entry.sampleGameIds, game.id);
      if (game.result === 'WIN') entry.wins++;
      else if (game.result === 'DRAW') entry.draws++;
      else if (game.result === 'LOSS') entry.losses++;
      if (accuracy !== null && accuracy !== undefined) entry.acc.push(accuracy);
      openingStats.set(key, entry);
    }

    const completeness = games.length
      ? Math.round(
          (timeTrouble.lossesOnTime / Math.max(1, decisiveLosses)) * 1000,
        ) / 10
      : null;

    return {
      gamesAnalyzed: analyzed.length,
      accuracy: {
        games: accuracies.length,
        average: accuracies.length
          ? Math.round(
              (accuracies.reduce((a, b) => a + b, 0) / accuracies.length) * 10,
            ) / 10
          : null,
      },
      blunderSquares: [...squareCounts.entries()]
        .map(([square, entry]) => ({
          square,
          count: entry.count,
          sampleGameIds: entry.games,
        }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8),
      phaseProfile: (Object.keys(phaseStats) as GamePhase[]).map((phase) => {
        const s = phaseStats[phase];
        return {
          phase,
          moves: s.moves,
          avgCentipawnLoss: s.moves ? Math.round((s.loss / s.moves) * 10) / 10 : 0,
          blunderRate: s.moves ? Math.round((s.blunders / s.moves) * 1000) / 10 : 0,
          accuracy: s.moves
            ? Math.round((s.accuracySum / s.moves) * 10) / 10
            : null,
          sampleGameIds: s.games,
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
            sampleGameIds: s.sampleGameIds,
          };
        })
        .sort((a, b) => b.games - a.games)
        .slice(0, 20),
      timeTrouble: { ...timeTrouble, shareOfLosses: completeness },
      tilt: analyzeTilt(tiltGames, { timezone: user?.timezone ?? 'UTC' }),
    };
  }

  /** 'w' | 'b' if the user can be matched to a side, else null (use all moves). */
  userColor(
    game: { whiteUsername?: string | null; blackUsername?: string | null },
    usernames: Set<string>,
  ): 'w' | 'b' | null {
    return userColor(game, usernames);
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
