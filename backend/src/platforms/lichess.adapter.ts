import { Chess } from 'chess.js';
import {
  UnknownPlatformUserError,
  type FetchOptions,
  type NormalizedGame,
  type PlatformName,
  type WhiteCentricResult,
} from './platforms.types';

const API_BASE = 'https://lichess.org/api';

/** The token itself was rejected (401/403), as opposed to Lichess being down. */
export class InvalidLichessTokenError extends Error {
  constructor() {
    super('Lichess rejected the token');
    this.name = 'InvalidLichessTokenError';
  }
}

/** Minimal Lichess API adapter (public games + token authed private games). */
export class LichessAdapter {
  readonly platform: PlatformName = 'LICHESS';

  /**
   * Check a personal access token against `GET /api/account`. Resolves the
   * token owner's Lichess id; throws `InvalidLichessTokenError` when Lichess
   * refuses the token.
   */
  async validateToken(token: string): Promise<string> {
    const res = await fetch(`${API_BASE}/account`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });
    if (res.status === 401 || res.status === 403) {
      throw new InvalidLichessTokenError();
    }
    if (!res.ok) {
      throw new Error(`Lichess account check failed (${res.status})`);
    }
    const body = (await res.json()) as { id?: string };
    if (!body.id) throw new Error('Lichess account check returned no id');
    return body.id;
  }

  /**
   * Fetch recent games for a username. Pass an OAuth personal token to
   * include private games (stored per-account via `POST /platforms/token`).
   */
  async fetchGames(
    username: string,
    opts: FetchOptions & { token?: string } = {},
  ): Promise<NormalizedGame[]> {
    const params = new URLSearchParams({
      max: String(opts.max ?? 50),
      pgnInJson: 'false',
      moves: 'true',
      opening: 'true',
      ...(opts.since ? { since: String(opts.since.getTime()) } : {}),
    });

    const res = await fetch(
      `${API_BASE}/games/user/${username}?${params.toString()}`,
      {
        headers: {
          Accept: 'application/x-chess-pgn',
          ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
        },
      },
    );
    if (res.status === 404) {
      throw new UnknownPlatformUserError('LICHESS', username);
    }
    if (res.status === 429) {
      const wait = Number(res.headers.get('retry-after') ?? 60) * 1000;
      throw new Error(`Lichess rate limit hit — retry after ${wait}ms`);
    }
    if (!res.ok) {
      throw new Error(`Lichess API error ${res.status}`);
    }

    // x-chess-pgn returns a PGN stream; split into per-game chunks.
    const text = await res.text();
    return this.parsePgnStream(text);
  }

  /** Newest public games, newest first (Lichess already answers newest first). */
  async fetchNewestGames(
    username: string,
    max: number,
  ): Promise<NormalizedGame[]> {
    const games = await this.fetchGames(username, { max });
    return games.slice(0, max);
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

      const chess = new Chess();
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
          whiteRating: this.parseElo(headers.WhiteElo),
          blackRating: this.parseElo(headers.BlackElo),
          result: this.mapResult(headers.Result),
          variant: headers.Variant || 'Standard',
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

  /** `WhiteElo`/`BlackElo` are PGN strings and may be "?" for guests. */
  private parseElo(value?: string): number | undefined {
    const elo = Number(value);
    return Number.isFinite(elo) && elo > 0 ? Math.round(elo) : undefined;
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
    if (!timeControl || timeControl === '-') return 'UNKNOWN';
    const seconds = Number(timeControl.split('+')[0]);
    if (isNaN(seconds)) return 'UNKNOWN';
    if (seconds < 120) return 'BULLET';
    if (seconds < 480) return 'BLITZ';
    if (seconds < 1800) return 'RAPID';
    return 'CLASSICAL';
  }

  /** White-centric: `1-0` = White won, `0-1` = White lost. */
  private mapResult(result?: string): WhiteCentricResult {
    if (result === '1-0') return 'WIN';
    if (result === '0-1') return 'LOSS';
    if (result === '1/2-1/2') return 'DRAW';
    return 'UNKNOWN';
  }
}
