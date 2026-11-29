export type PlatformName = 'CHESS_COM' | 'LICHESS';

/** An adapter got a 404 from the platform: there is no such player. */
export class UnknownPlatformUserError extends Error {
  constructor(
    readonly platform: PlatformName,
    readonly username: string,
  ) {
    super(
      `${platform === 'CHESS_COM' ? 'chess.com' : 'Lichess'} has no player "${username}"`,
    );
    this.name = 'UnknownPlatformUserError';
  }
}

export type TimeClassName =
  | 'BULLET'
  | 'BLITZ'
  | 'RAPID'
  | 'CLASSICAL'
  | 'CORRESPONDENCE'
  | 'DAILY'
  | 'ULTRA_BULLET'
  | 'UNKNOWN';

/**
 * `result` is reported from **White's** perspective (`WIN` = White won).
 * `PlatformsService` converts it to the importing user's perspective.
 */
export type WhiteCentricResult = 'WIN' | 'LOSS' | 'DRAW' | 'UNKNOWN';

/** Normalized game shape returned by all platform adapters. */
export interface NormalizedGame {
  platform: PlatformName;
  externalId: string;
  pgn: string;
  timeControl?: string;
  timeClass?: TimeClassName;
  rated?: boolean;
  whiteUsername?: string;
  blackUsername?: string;
  /** Elo of each side as reported by the platform, when it reports one. */
  whiteRating?: number;
  blackRating?: number;
  result?: WhiteCentricResult;
  /** Variant tag as reported by the platform (`Standard`, `Chess960`, …). */
  variant?: string;
  openingName?: string;
  playedAt?: Date;
  endReason?: string;
}

export interface FetchOptions {
  /** Only return games played at/after this date (incremental sync). */
  since?: Date;
  /** Cap on games returned. Omitted means the player's whole archive. */
  max?: number;
}
