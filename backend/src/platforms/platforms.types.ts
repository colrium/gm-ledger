export type PlatformName = 'CHESS_COM' | 'LICHESS';

/** Normalized game shape returned by all platform adapters. */
export interface NormalizedGame {
  platform: PlatformName;
  externalId: string;
  pgn: string;
  timeControl?: string;
  timeClass?:
    | 'BULLET'
    | 'BLITZ'
    | 'RAPID'
    | 'CLASSICAL'
    | 'CORRESPONDENCE'
    | 'DAILY'
    | 'ULTRA_BULLET'
    | 'UNKNOWN';
  rated?: boolean;
  whiteUsername?: string;
  blackUsername?: string;
  result?: 'WIN' | 'LOSS' | 'DRAW' | 'UNKNOWN';
  openingName?: string;
  playedAt?: Date;
  endReason?: string;
}
