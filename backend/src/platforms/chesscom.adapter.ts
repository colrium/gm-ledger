import type { NormalizedGame, PlatformName } from './platforms.types';

const API_BASE = 'https://api.chess.com/pub';

interface ChessComGame {
  url: string;
  pgn?: string;
  time_control?: string;
  time_class?: string;
  rated?: boolean;
  white: { username: string; result: string };
  black: { username: string; result: string };
  end_time: number;
  eco?: string;
}

/** Minimal chess.com PubAPI adapter (no auth needed for public archives). */
export class ChessComAdapter {
  readonly platform: PlatformName = 'CHESS_COM';

  async fetchGames(username: string, year?: number, month?: number): Promise<NormalizedGame[]> {
    const now = new Date();
    const games: NormalizedGame[] = [];

    // Default: fetch the last 3 completed months of archives.
    const periods: { y: number; m: number }[] = [];
    if (year && month) {
      periods.push({ y: year, m: month });
    } else {
      for (let i = 0; i < 3; i++) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        periods.push({ y: d.getFullYear(), m: d.getMonth() + 1 });
      }
    }

    for (const { y, m } of periods) {
      const url = `${API_BASE}/player/${username}/games/${y}/${String(m).padStart(2, '0')}`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'GML/0.1 (chess analysis platform)' },
      });
      if (!res.ok) continue; // skip months with no data / 404
      const body = (await res.json()) as { games?: ChessComGame[] };
      for (const g of body.games ?? []) {
        games.push(this.normalize(g));
      }
    }

    return games;
  }

  private normalize(g: ChessComGame): NormalizedGame {
    const whiteResult = this.mapResult(g.white.result, 'white', g);
    return {
      platform: 'CHESS_COM',
      externalId: g.url,
      pgn: g.pgn ?? '',
      timeControl: g.time_control,
      timeClass: this.mapTimeClass(g.time_class),
      rated: g.rated,
      whiteUsername: g.white.username,
      blackUsername: g.black.username,
      result: whiteResult,
      playedAt: new Date(g.end_time * 1000),
    };
  }

  private mapTimeClass(tc?: string): NormalizedGame['timeClass'] {
    switch (tc) {
      case 'bullet':
        return 'BULLET';
      case 'blitz':
        return 'BLITZ';
      case 'rapid':
        return 'RAPID';
      case 'classical':
        return 'CLASSICAL';
      case 'daily':
        return 'DAILY';
      default:
        return 'UNKNOWN';
    }
  }

  /** chess.com result codes: "win" for the winner, timeout/resign/etc otherwise. */
  private mapResult(
    result: string,
    _side: 'white' | 'black',
    g: ChessComGame,
  ): NormalizedGame['result'] {
    // Determine from the requested user's perspective is handled by the caller;
    // here we report the game outcome from White's perspective.
    if (result === 'win' && g.white.username) return 'WIN';
    if (result === 'agreed' || result === 'repetition' || result === 'stalemate')
      return 'DRAW';
    return 'LOSS';
  }
}
