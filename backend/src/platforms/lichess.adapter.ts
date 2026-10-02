import type { NormalizedGame, PlatformName } from './platforms.types';

const API_BASE = 'https://lichess.org/api';

interface LichessGame {
  id: string;
  rated?: boolean;
  variant: string;
  speed: string;
  perf: string;
  createdAt: number;
  lastMoveAt?: number;
  status: string;
  players?: {
    white?: { user?: { name: string }; rating?: number };
    black?: { user?: { name: string }; rating?: number };
  };
  winner?: 'white' | 'black';
  opening?: { name: string; eco: string };
  moves?: string;
  clock?: { initial: number; increment: number; totalTime?: number };
}

/** Minimal Lichess API adapter for public game export. */
export class LichessAdapter {
  readonly platform: PlatformName = 'LICHESS';

  /** Fetch recent games for a username (public API, optional token for more). */
  async fetchGames(
    username: string,
    max = 50,
    token?: string,
  ): Promise<NormalizedGame[]> {
    const params = new URLSearchParams({
      max: String(max),
      pgnInJson: 'false',
      moves: 'true',
      opening: 'true',
    });

    const res = await fetch(
      `${API_BASE}/games/user/${username}?${params.toString()}`,
      {
        headers: {
          Accept: 'application/x-chess-pgn',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      },
    );
    if (!res.ok) {
      throw new Error(`Lichess API error ${res.status}`);
    }

    // Response is NDJSON when Accept is x-chess-pgn? No — NDJSON for json;
    // x-chess-pgn returns a PGN stream. Parse the PGN stream instead.
    const text = await res.text();
    return this.parsePgnStream(text);
  }

  /** Split a PGN stream into games and normalize. */
  private parsePgnStream(stream: string): NormalizedGame[] {
    const games: NormalizedGame[] = [];
    const chunks = stream.split('\n\n\n').filter((c) => c.trim());

    for (const chunk of chunks) {
      const headers = this.parseHeaders(chunk);
      const movesMatch = chunk.match(/(?<=\n\n)([\s\S]*)$/);
      const sanMoves =
        movesMatch?.[1]
          ?.replace(/\{[^}]*\}/g, '')
          .replace(/\d+\.(\.\.)?/g, '')
          .replace(/(1-0|0-1|1\/2-1\/2|\*)/g, '')
          .trim()
          .split(/\s+/)
          .filter(Boolean) ?? [];

      const chess = new (require('chess.js').Chess)();
      try {
        sanMoves.forEach((san) => chess.move(san));
        const pgn = this.buildPgn(headers, sanMoves);
        games.push({
          platform: 'LICHESS',
          externalId: headers.Site?.split('/').pop() ?? crypto.randomUUID(),
          pgn,
          timeClass: this.mapSpeed(headers.TimeControl),
          rated: headers.Rated === '1',
          whiteUsername: headers.White,
          blackUsername: headers.Black,
          result: this.mapResult(headers.Result),
          openingName: headers.Opening,
          playedAt: headers.UTCDate
            ? new Date(`${headers.UTCDate} ${headers.UTCTime ?? '00:00:00'}Z`)
            : undefined,
          endReason: headers.Termination,
        });
      } catch {
        // Skip unparsable games rather than failing the whole import.
        continue;
      }
    }

    return games;
  }

  private parseHeaders(chunk: string): Record<string, string> {
    const headers: Record<string, string> = {};
    for (const line of chunk.split('\n')) {
      const match = /^\[(\w+)\s+"(.*)"\]/.exec(line);
      if (match) headers[match[1]] = match[2];
    }
    return headers;
  }

  private buildPgn(headers: Record<string, string>, moves: string[]): string {
    const headerLines = Object.entries(headers)
      .map(([k, v]) => `[${k} "${v}"]`)
      .join('\n');
    const body = moves
      .map((san, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${san}` : san))
      .join(' ');
    return `${headerLines}\n\n${body} ${headers.Result ?? '*'}`;
  }

  private mapSpeed(timeControl?: string): NormalizedGame['timeClass'] {
    if (!timeControl) return 'UNKNOWN';
    const seconds = Number(timeControl.split('+')[0]);
    if (isNaN(seconds)) return 'UNKNOWN';
    if (seconds < 120) return 'BULLET';
    if (seconds < 480) return 'BLITZ';
    if (seconds < 1800) return 'RAPID';
    return 'CLASSICAL';
  }

  private mapResult(result?: string): NormalizedGame['result'] {
    if (result === '1-0') return 'WIN';
    if (result === '0-1') return 'WIN';
    if (result === '1/2-1/2') return 'DRAW';
    return 'UNKNOWN';
  }
}
