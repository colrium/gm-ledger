import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { Chess } from 'chess.js';
import { PrismaService } from '../prisma/prisma.service';
import { OpeningsService } from '../openings/openings.service';
import { appConfig } from '../config/app.config';
import { ChessComAdapter } from './chesscom.adapter';
import { LichessAdapter } from './lichess.adapter';
import type {
  FetchOptions,
  NormalizedGame,
  PlatformName,
  WhiteCentricResult,
} from './platforms.types';

type UserPerspectiveResult =
  | 'WIN'
  | 'LOSS'
  | 'DRAW'
  | 'ABANDONED'
  | 'TIMEOUT'
  | 'FORFEIT'
  | 'UNKNOWN';

@Injectable()
export class PlatformsService {
  private readonly logger = new Logger(PlatformsService.name);
  private readonly adapters: Record<PlatformName, ChessComAdapter | LichessAdapter> =
    {
      CHESS_COM: new ChessComAdapter(),
      LICHESS: new LichessAdapter(),
    };

  constructor(
    private readonly prisma: PrismaService,
    private readonly openings: OpeningsService,
    @Inject(appConfig.KEY)
    private readonly config: ConfigType<typeof appConfig>,
  ) {}

  /** Ensure a PlatformAccount row exists for (userId, platform, username). */
  async linkAccount(userId: string, platform: PlatformName, username: string) {
    return this.prisma.platformAccount.upsert({
      where: { platform_username: { platform, username } },
      create: { userId, platform, username },
      update: {},
    });
  }

  /**
   * Store a Lichess OAuth personal token for private-game imports.
   * The token lives on the account row (user settings surface).
   */
  async setToken(userId: string, platform: PlatformName, username: string, token: string) {
    const account = await this.linkAccount(userId, platform, username);
    const updated = await this.prisma.platformAccount.update({
      where: { id: account.id },
      data: { lichessToken: token },
    });
    // Never echo the secret back to the caller.
    const { lichessToken: _omit, ...safe } = updated;
    return safe;
  }

  async clearToken(userId: string, platform: PlatformName, username: string) {
    const account = await this.linkAccount(userId, platform, username);
    const updated = await this.prisma.platformAccount.update({
      where: { id: account.id },
      data: { lichessToken: null },
    });
    const { lichessToken: _omit, ...safe } = updated;
    return safe;
  }

  /**
   * Fetch games from a platform and upsert them into the DB.
   * Idempotent: games already present (unique platform+externalId) are
   * counted as skipped, so double-sync imports each game exactly once.
   * Incremental: only games newer than the account's `lastSyncAt` cursor
   * are requested; the cursor advances to the newest import.
   */
  async syncGames(
    platform: PlatformName,
    username: string,
    userId: string,
    max = 50,
  ): Promise<{ imported: number; skipped: number }> {
    const account = await this.linkAccount(userId, platform, username);
    const adapter = this.adapters[platform];
    const opts: FetchOptions = {
      max,
      ...(account.lastSyncAt ? { since: account.lastSyncAt } : {}),
    };

    const games =
      adapter instanceof LichessAdapter
        ? await adapter.fetchGames(username, {
            ...opts,
            ...(account.lichessToken ? { token: account.lichessToken } : {}),
          })
        : await (adapter as ChessComAdapter).fetchGames(username, opts);

    let imported = 0;
    let skipped = 0;
    let newest: { at: Date; externalId: string } | null = null;

    for (const game of games) {
      if (!game.pgn) {
        skipped++;
        continue;
      }
      if (!this.isAllowedVariant(game)) {
        this.logger.log(`Skipping variant game ${game.externalId} (${game.variant})`);
        skipped++;
        continue;
      }
      // True idempotency check against the unique constraint target.
      const existing = await this.prisma.game.findUnique({
        where: {
          platform_externalId: { platform: game.platform, externalId: game.externalId },
        },
        select: { id: true },
      });
      if (existing) {
        skipped++;
        continue;
      }
      // Fill in opening names the adapter didn't provide (chess.com
      // archives carry no opening field) via SAN-prefix detection.
      if (!game.openingName) {
        game.openingName = this.detectOpening(game.pgn)?.name;
      }
      try {
        await this.prisma.game.create({
          data: {
            accountId: account.id,
            platform: game.platform,
            externalId: game.externalId,
            pgn: game.pgn,
            timeControl: game.timeControl,
            timeClass: game.timeClass,
            rated: game.rated,
            whiteUsername: game.whiteUsername,
            blackUsername: game.blackUsername,
            result: this.toUserPerspective(game, username),
            openingName: game.openingName,
            playedAt: game.playedAt,
            endReason: game.endReason,
          },
        });
        imported++;
        if (game.playedAt && (!newest || game.playedAt > newest.at)) {
          newest = { at: game.playedAt, externalId: game.externalId };
        }
      } catch (err) {
        this.logger.warn(
          `Failed to import game ${game.externalId}: ${(err as Error).message}`,
        );
        skipped++;
      }
    }

    // Advance the incremental-sync cursor (even on all-skipped runs, so a
    // failed-then-fixed import doesn't refetch forever — cursor only moves
    // forward to games actually seen this run).
    if (newest) {
      const cursor = newest as { at: Date; externalId: string };
      const current = account.lastSyncAt?.getTime() ?? 0;
      if (cursor.at.getTime() >= current) {
        await this.prisma.platformAccount.update({
          where: { id: account.id },
          data: { lastSyncAt: cursor.at, lastSyncExternalId: cursor.externalId },
        });
      }
    }

    return { imported, skipped };
  }

  /**
   * Convert a white-centric adapter result to the importing user's
   * perspective. Draws/unknowns are symmetric; wins/losses flip when the
   * user played Black.
   */
  toUserPerspective(
    game: Pick<NormalizedGame, 'result' | 'whiteUsername' | 'blackUsername'>,
    username: string,
  ): UserPerspectiveResult {
    const result: WhiteCentricResult = game.result ?? 'UNKNOWN';
    if (result === 'DRAW' || result === 'UNKNOWN') return result;
    const lower = username.toLowerCase();
    const userIsWhite = game.whiteUsername?.toLowerCase() === lower;
    const userIsBlack = game.blackUsername?.toLowerCase() === lower;
    if (!userIsWhite && !userIsBlack) return 'UNKNOWN';
    const whiteWon = result === 'WIN';
    const userWon = userIsWhite ? whiteWon : !whiteWon;
    return userWon ? 'WIN' : 'LOSS';
  }

  /** Variants (Chess960, …) are rejected unless ALLOW_VARIANTS=true. */
  isAllowedVariant(game: Pick<NormalizedGame, 'variant'>): boolean {
    if (this.config.allowVariants) return true;
    const variant = (game.variant ?? 'Standard').toLowerCase();
    return variant === 'standard' || variant === 'chess' || variant === '';
  }

  /** Detect an opening name from a game's PGN (chess.js-parsed). */
  detectOpening(pgn: string) {
    try {
      const chess = new Chess();
      chess.loadPgn(pgn);
      return this.openings.detect(chess.history());
    } catch {
      return null;
    }
  }

  /**
   * Backfill `openingName` for games imported before opening detection.
   * Returns the number of games updated.
   */
  async backfillOpenings(accountId?: string): Promise<{ updated: number }> {
    const games = await this.prisma.game.findMany({
      where: { ...(accountId ? { accountId } : {}), openingName: null },
      select: { id: true, pgn: true },
    });
    let updated = 0;
    for (const game of games) {
      const match = this.detectOpening(game.pgn);
      if (!match) continue;
      await this.prisma.game.update({
        where: { id: game.id },
        data: { openingName: match.name },
      });
      updated++;
    }
    return { updated };
  }
}
