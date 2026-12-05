import {
  BadGatewayException,
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { Chess } from 'chess.js';
import { PrismaService } from '../prisma/prisma.service';
import { OpeningsService } from '../openings/openings.service';
import { ProgressService } from '../progress/progress.service';
import { appConfig } from '../config/app.config';
import { withoutAccountSecret } from '../common/public-account';
import { SHARED_SCOPE } from '../common/scope';
import { ChessComAdapter } from './chesscom.adapter';
import { InvalidLichessTokenError, LichessAdapter } from './lichess.adapter';
import {
  UnknownPlatformUserError,
  type FetchOptions,
  type NormalizedGame,
  type PlatformName,
  type WhiteCentricResult,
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
    private readonly progress: ProgressService,
  ) {}

  /** Ensure a linked PlatformAccount row exists for the caller's username. */
  async linkAccount(userId: string, platform: PlatformName, username: string) {
    return this.prisma.platformAccount.upsert({
      where: { scopeKey_platform_username: { scopeKey: userId, platform, username } },
      create: {
        userId,
        scopeKey: userId,
        platform,
        username,
        purpose: 'SYNCED',
      },
      update: {},
    });
  }

  /**
   * The bot archive a "play like a player" build imports into. It is
   * deliberately not a linked account: `purpose` is `BOT`, it has no owner,
   * it is never synced, and every account read selects `SYNCED` rows only,
   * so these games cannot appear in Settings, the library, progress, the
   * repertoire or the dashboard.
   */
  findOrCreateBotArchive(platform: PlatformName, username: string) {
    return this.prisma.platformAccount.upsert({
      where: {
        scopeKey_platform_username: { scopeKey: SHARED_SCOPE, platform, username },
      },
      create: {
        userId: null,
        scopeKey: SHARED_SCOPE,
        platform,
        username,
        purpose: 'BOT',
      },
      // A row imported before the marker existed is the bot archive too.
      update: { purpose: 'BOT' },
    });
  }

  /**
   * The user's linked accounts, oldest first, with a game count for the
   * Settings list and no stored secret.
   */
  async listAccounts(userId: string, take = 20) {
    const accounts = await this.prisma.platformAccount.findMany({
      where: { userId, purpose: 'SYNCED' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: Math.min(Math.max(Math.trunc(take), 1), 50),
      include: { _count: { select: { games: true } } },
    });
    return accounts.map(({ _count, ...account }) => ({
      ...withoutAccountSecret(account),
      // Whether a private-import token is stored, never the token itself, so
      // Settings can offer "remove" without being able to read the secret.
      hasToken: Boolean(account.lichessToken),
      gameCount: _count.games,
    }));
  }

  /**
   * The bot archives Settings lists separately: the caller's own and the
   * shared ones a build imported once. They are not linked accounts and
   * never feed the library, progress, repertoire or dashboard.
   */
  async listBotArchives(userId: string, take = 50) {
    const rows = await this.prisma.platformAccount.findMany({
      where: {
        purpose: 'BOT',
        OR: [{ userId }, { userId: null }],
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: Math.min(Math.max(Math.trunc(take), 1), 50),
      include: { _count: { select: { games: true } } },
    });
    return rows.map(({ _count, ...account }) => ({
      ...withoutAccountSecret(account),
      gameCount: _count.games,
      shared: account.userId === null,
    }));
  }

  /**
   * Unlink an account. Its imported games go with it (the FK cascades), so the
   * caller is told how many rows that is. Accounts belonging to another user
   * are reported as missing, never deleted.
   */
  async unlinkAccount(userId: string, id: string) {
    const account = await this.prisma.platformAccount.findFirst({
      where: { id, userId },
      select: { id: true, _count: { select: { games: true } } },
    });
    if (!account) throw new NotFoundException(`Platform account ${id} not found`);
    await this.prisma.platformAccount.delete({ where: { id: account.id } });
    return { deleted: true, gamesDeleted: account._count.games };
  }

  /**
   * Store a Lichess OAuth personal token for private-game imports.
   * The token lives on the account row (user settings surface). It is checked
   * against Lichess first, so a typo fails here instead of at import time.
   */
  async setToken(userId: string, platform: PlatformName, username: string, token: string) {
    if (platform === 'LICHESS') {
      try {
        await (this.adapters.LICHESS as LichessAdapter).validateToken(token);
      } catch (err) {
        if (err instanceof InvalidLichessTokenError) {
          throw new BadRequestException(
            'Lichess rejected this token — check it has the read:games scope, or create a new one.',
          );
        }
        throw new BadGatewayException('Could not verify the Lichess token right now.');
      }
    }
    const account = await this.linkAccount(userId, platform, username);
    const updated = await this.prisma.platformAccount.update({
      where: { id: account.id },
      data: { lichessToken: token },
    });
    // Never echo the secret back to the caller.
    return withoutAccountSecret(updated);
  }

  async clearToken(userId: string, platform: PlatformName, username: string) {
    const account = await this.linkAccount(userId, platform, username);
    const updated = await this.prisma.platformAccount.update({
      where: { id: account.id },
      data: { lichessToken: null },
    });
    return withoutAccountSecret(updated);
  }

  /**
   * Fetch games from a platform and upsert them into the DB.
   * Idempotent: games already present (unique platform+externalId) are
   * counted as skipped, so double-sync imports each game exactly once.
   * The first sync (no cursor) imports the player's **whole** archive, so
   * linking a username fills the library immediately; later syncs ask only
   * for games newer than the `lastSyncAt` cursor.
   */
  async syncGames(
    platform: PlatformName,
    username: string,
    userId: string,
    max?: number,
  ): Promise<{ imported: number; skipped: number }> {
    const adapter = this.adapters[platform];
    // Fetch before linking: an unknown player must not leave an account row
    // (and its token/cursor) behind on a failed first sync.
    const existing = await this.prisma.platformAccount.findUnique({
      where: { scopeKey_platform_username: { scopeKey: userId, platform, username } },
      select: { lastSyncAt: true, lichessToken: true },
    });
    const opts: FetchOptions = {
      ...(max ? { max } : {}),
      ...(existing?.lastSyncAt ? { since: existing.lastSyncAt } : {}),
    };

    let games: NormalizedGame[];
    try {
      games =
        adapter instanceof LichessAdapter
          ? await adapter.fetchGames(username, {
              ...opts,
              ...(existing?.lichessToken ? { token: existing.lichessToken } : {}),
            })
          : await (adapter as ChessComAdapter).fetchGames(username, opts);
    } catch (err) {
      if (err instanceof UnknownPlatformUserError) {
        throw new NotFoundException(err.message);
      }
      throw err;
    }
    const account = await this.linkAccount(userId, platform, username);

    let imported = 0;
    let skipped = 0;
    let newest: { at: Date; externalId: string } | null = null;

    for (const game of games) {
      // Track the cursor from every game fetched, imported or not: an archive
      // that is already stored must not be walked again on the next sync.
      if (game.playedAt && (!newest || game.playedAt > newest.at)) {
        newest = { at: game.playedAt, externalId: game.externalId };
      }
      if (!game.pgn) {
        skipped++;
        continue;
      }
      if (!this.isAllowedVariant(game)) {
        this.logger.log(`Skipping variant game ${game.externalId} (${game.variant})`);
        skipped++;
        continue;
      }
      // Idempotency check against the unique constraint target.
      const duplicate = await this.prisma.game.findUnique({
        where: {
          accountId_externalId: { accountId: account.id, externalId: game.externalId },
        },
        select: { id: true },
      });
      if (duplicate) {
        skipped++;
        continue;
      }
      try {
        await this.storeGame(account.id, game, username);
        imported++;
      } catch (err) {
        this.logger.warn(
          `Failed to import game ${game.externalId}: ${(err as Error).message}`,
        );
        skipped++;
      }
    }

    // Advance the incremental-sync cursor (even on all-skipped runs, so an
    // unchanged archive isn't re-walked month by month every time).
    if (newest) {
      const current = account.lastSyncAt?.getTime() ?? 0;
      if (newest.at.getTime() >= current) {
        await this.prisma.platformAccount.update({
          where: { id: account.id },
          data: { lastSyncAt: newest.at, lastSyncExternalId: newest.externalId },
        });
      }
    }

    // The other moment real data appears: rebuild the daily rows now, so a
    // newly imported archive charts weeks of history instead of starting at
    // today (and the page leaves its sample state without the nightly job).
    if (imported > 0) void this.progress.snapshotAfterChange(userId);

    return { imported, skipped };
  }

  /**
   * Import the newest public games of a username that is not in the caller's
   * archive, so a bot can be built from real games. chess.com is tried first,
   * then Lichess; the games are stored on a shared account because they were
   * not imported through one of the caller's linked accounts.
   */
  async importRecentGames(
    username: string,
    max: number,
  ): Promise<{ platform: PlatformName | null; imported: number; skipped: number }> {
    for (const platform of ['CHESS_COM', 'LICHESS'] as PlatformName[]) {
      const adapter = this.adapters[platform];
      let games: NormalizedGame[];
      try {
        games =
          adapter instanceof LichessAdapter
            ? await adapter.fetchNewestGames(username, max)
            : await (adapter as ChessComAdapter).fetchNewestGames(username, max);
      } catch (err) {
        if (err instanceof UnknownPlatformUserError) continue;
        throw err;
      }
      const newest = games
        .filter((game) => game.pgn && this.isAllowedVariant(game))
        .slice(0, max);
      if (newest.length === 0) {
        return { platform, imported: 0, skipped: games.length };
      }

      const account = await this.findOrCreateBotArchive(platform, username);
      let imported = 0;
      let skipped = 0;
      for (const game of newest) {
        const duplicate = await this.prisma.game.findUnique({
          where: {
            accountId_externalId: { accountId: account.id, externalId: game.externalId },
          },
          select: { id: true },
        });
        if (duplicate) {
          skipped++;
          continue;
        }
        try {
          await this.storeGame(account.id, game, username);
          imported++;
        } catch (err) {
          this.logger.warn(
            `Failed to import game ${game.externalId}: ${(err as Error).message}`,
          );
          skipped++;
        }
      }
      return { platform, imported, skipped };
    }
    // Neither platform knows the username; the caller reports it as not found.
    return { platform: null, imported: 0, skipped: 0 };
  }

  /** One stored game, with its opening name and user-relative result. */
  private async storeGame(
    accountId: string,
    game: NormalizedGame,
    username: string,
  ) {
    // Fill in opening names the adapter didn't provide (chess.com archives
    // carry no opening field) via SAN-prefix detection.
    if (!game.openingName) {
      game.openingName = this.detectOpening(game.pgn)?.name;
    }
    return this.prisma.game.create({
      data: {
        accountId,
        platform: game.platform,
        externalId: game.externalId,
        pgn: game.pgn,
        timeControl: game.timeControl,
        timeClass: game.timeClass,
        rated: game.rated,
        whiteUsername: game.whiteUsername,
        blackUsername: game.blackUsername,
        whiteRating: game.whiteRating,
        blackRating: game.blackRating,
        result: this.toUserPerspective(game, username),
        openingName: game.openingName,
        playedAt: game.playedAt,
        endReason: game.endReason,
      },
    });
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
