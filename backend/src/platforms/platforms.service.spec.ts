import { BadGatewayException, BadRequestException, NotFoundException } from '@nestjs/common';
import { PlatformsService } from './platforms.service';
import { OpeningsService } from '../openings/openings.service';
import type { PrismaService } from '../prisma/prisma.service';
import { ChessComAdapter } from './chesscom.adapter';
import { InvalidLichessTokenError, LichessAdapter } from './lichess.adapter';
import { UnknownPlatformUserError, type NormalizedGame } from './platforms.types';
import type { ProgressService } from '../progress/progress.service';

function makeService(allowVariants = false): PlatformsService {
  return makeServiceWith({}, allowVariants);
}

function makeServiceWith(
  prisma: Record<string, unknown>,
  allowVariants = false,
): PlatformsService {
  return new PlatformsService(
    prisma as unknown as PrismaService,
    new OpeningsService(),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    { allowVariants } as any,
    { snapshotAfterChange: jest.fn() } as unknown as ProgressService,
  );
}

describe('PlatformsService (result perspective + variants, no DB)', () => {
  it('reports WIN from the user perspective as White', () => {
    const svc = makeService();
    expect(
      svc.toUserPerspective(
        { result: 'WIN', whiteUsername: 'Anna', blackUsername: 'Bob' },
        'anna',
      ),
    ).toBe('WIN');
    expect(
      svc.toUserPerspective(
        { result: 'LOSS', whiteUsername: 'Anna', blackUsername: 'Bob' },
        'anna',
      ),
    ).toBe('LOSS');
  });

  it('flips WIN/LOSS when the user played Black', () => {
    const svc = makeService();
    expect(
      svc.toUserPerspective(
        { result: 'WIN', whiteUsername: 'Anna', blackUsername: 'Bob' },
        'BOB',
      ),
    ).toBe('LOSS');
    expect(
      svc.toUserPerspective(
        { result: 'LOSS', whiteUsername: 'Anna', blackUsername: 'Bob' },
        'bob',
      ),
    ).toBe('WIN');
  });

  it('keeps draws and unknown results symmetric', () => {
    const svc = makeService();
    for (const user of ['anna', 'bob', 'stranger']) {
      expect(
        svc.toUserPerspective(
          { result: 'DRAW', whiteUsername: 'Anna', blackUsername: 'Bob' },
          user,
        ),
      ).toBe('DRAW');
      expect(
        svc.toUserPerspective(
          { result: 'UNKNOWN', whiteUsername: 'Anna', blackUsername: 'Bob' },
          user,
        ),
      ).toBe('UNKNOWN');
    }
  });

  it('returns UNKNOWN when the user did not play the game', () => {
    const svc = makeService();
    expect(
      svc.toUserPerspective(
        { result: 'WIN', whiteUsername: 'Anna', blackUsername: 'Bob' },
        'carol',
      ),
    ).toBe('UNKNOWN');
  });

  it('rejects variants unless the flag is on', () => {
    expect(makeService(false).isAllowedVariant({ variant: 'Chess960' })).toBe(false);
    expect(makeService(false).isAllowedVariant({ variant: 'Standard' })).toBe(true);
    expect(makeService(false).isAllowedVariant({})).toBe(true);
    expect(makeService(true).isAllowedVariant({ variant: 'Chess960' })).toBe(true);
  });

  it('detects openings from PGN for backfill', () => {
    const svc = makeService();
    const match = svc.detectOpening(
      '[Event "x"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 *',
    );
    expect(match?.name).toBe('Italian Game');
  });
});

describe('PlatformsService account management', () => {
  it('lists only the caller\'s accounts, with game counts and no token', async () => {
    const findMany = jest.fn().mockResolvedValue([
      {
        id: 'acc-1',
        userId: 'u1',
        platform: 'LICHESS',
        username: 'bob',
        lichessToken: 'secret',
        lastSyncAt: null,
        _count: { games: 3 },
      },
    ]);
    const svc = makeServiceWith({ platformAccount: { findMany } });

    const rows = await svc.listAccounts('u1');

    // The bot archive is not a linked account, so Settings never lists it.
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'u1', purpose: 'SYNCED' },
      }),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: 'acc-1',
      username: 'bob',
      gameCount: 3,
      hasToken: true,
    });
    expect('lichessToken' in rows[0]).toBe(false);
  });

  it('imports a bot build into the bot archive, not a linked account', async () => {
    const upsert = jest.fn().mockResolvedValue({ id: 'acc-bot' });
    const svc = makeServiceWith({ platformAccount: { upsert } });

    await svc.findOrCreateBotArchive('CHESS_COM', 'rival');

    expect(upsert).toHaveBeenCalledWith({
      where: {
        scopeKey_platform_username: {
          scopeKey: 'shared',
          platform: 'CHESS_COM',
          username: 'rival',
        },
      },
      create: {
        userId: null,
        scopeKey: 'shared',
        platform: 'CHESS_COM',
        username: 'rival',
        purpose: 'BOT',
      },
      update: { purpose: 'BOT' },
    });
  });

  it('lists bot archives separately from linked accounts', async () => {
    const findMany = jest.fn().mockResolvedValue([
      {
        id: 'acc-bot',
        userId: 'u1',
        scopeKey: 'u1',
        platform: 'CHESS_COM',
        username: 'rival',
        lichessToken: null,
        _count: { games: 5 },
      },
      {
        id: 'acc-shared',
        userId: null,
        scopeKey: 'shared',
        platform: 'LICHESS',
        username: 'other-rival',
        lichessToken: null,
        _count: { games: 5 },
      },
    ]);
    const svc = makeServiceWith({ platformAccount: { findMany } });

    const rows = await svc.listBotArchives('u1');

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          purpose: 'BOT',
          OR: [{ userId: 'u1' }, { userId: null }],
        },
      }),
    );
    expect(rows.map((row) => row.shared)).toEqual([false, true]);
    expect(rows[0].gameCount).toBe(5);
  });

  it('reports an account the caller does not own as not found', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const remove = jest.fn();
    const svc = makeServiceWith({ platformAccount: { findFirst, delete: remove } });

    await expect(svc.unlinkAccount('u1', 'acc-foreign')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'acc-foreign', userId: 'u1' } }),
    );
    expect(remove).not.toHaveBeenCalled();
  });

  it('deletes the account and reports how many games go with it', async () => {
    const findFirst = jest
      .fn()
      .mockResolvedValue({ id: 'acc-1', _count: { games: 4 } });
    const remove = jest.fn().mockResolvedValue({ id: 'acc-1' });
    const svc = makeServiceWith({ platformAccount: { findFirst, delete: remove } });

    await expect(svc.unlinkAccount('u1', 'acc-1')).resolves.toEqual({
      deleted: true,
      gamesDeleted: 4,
    });
    expect(remove).toHaveBeenCalledWith({ where: { id: 'acc-1' } });
  });

  it('rejects a Lichess token before storing it when Lichess refuses it', async () => {
    const upsert = jest.fn();
    const validate = jest
      .spyOn(LichessAdapter.prototype, 'validateToken')
      .mockRejectedValue(new InvalidLichessTokenError());
    const svc = makeServiceWith({ platformAccount: { upsert } });

    await expect(
      svc.setToken('u1', 'LICHESS', 'bob', 'bad-token'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(upsert).not.toHaveBeenCalled();
    validate.mockRestore();
  });

  it('stores a validated Lichess token without echoing it', async () => {
    const account = { id: 'acc-1', platform: 'LICHESS', username: 'bob' };
    const upsert = jest.fn().mockResolvedValue(account);
    const update = jest.fn().mockResolvedValue({ ...account, lichessToken: 'good-token' });
    const validate = jest
      .spyOn(LichessAdapter.prototype, 'validateToken')
      .mockResolvedValue('bob-id');
    const svc = makeServiceWith({ platformAccount: { upsert, update } });

    const result = await svc.setToken('u1', 'LICHESS', 'bob', 'good-token');

    expect(validate).toHaveBeenCalledWith('good-token');
    expect(update).toHaveBeenCalledWith({
      where: { id: 'acc-1' },
      data: { lichessToken: 'good-token' },
    });
    expect('lichessToken' in result).toBe(false);
    validate.mockRestore();
  });

  it('asks for the whole archive on a first sync and advances the cursor', async () => {
    const game: NormalizedGame = {
      platform: 'CHESS_COM',
      externalId: 'https://www.chess.com/game/live/1',
      pgn: '1. e4 *',
      whiteUsername: 'bob',
      blackUsername: 'ann',
      result: 'WIN',
      variant: 'Standard',
      playedAt: new Date('2026-11-01T10:00:00.000Z'),
    };
    const fetchGames = jest
      .spyOn(ChessComAdapter.prototype, 'fetchGames')
      .mockResolvedValue([game]);
    const prisma = {
      platformAccount: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest
          .fn()
          .mockResolvedValue({ id: 'acc-1', lastSyncAt: null }),
        update: jest.fn().mockResolvedValue({}),
      },
      // The game was imported by an earlier run: nothing new, only a skip.
      game: {
        findUnique: jest.fn().mockResolvedValue({ id: 'existing' }),
        create: jest.fn(),
      },
    };
    const svc = makeServiceWith(prisma);

    const result = await svc.syncGames('CHESS_COM', 'bob', 'u1');

    expect(result).toEqual({ imported: 0, skipped: 1 });
    // No `max`: the adapter is asked for every month of the archive.
    expect(fetchGames).toHaveBeenCalledWith('bob', {});
    // The cursor still moves to the newest game seen, so an unchanged archive
    // is not re-walked month by month on the next sync.
    expect(prisma.platformAccount.update).toHaveBeenCalledWith({
      where: { id: 'acc-1' },
      data: {
        lastSyncAt: game.playedAt,
        lastSyncExternalId: game.externalId,
      },
    });
    fetchGames.mockRestore();
  });

  it('maps an unknown player to 404 without linking the account first', async () => {
    const fetchGames = jest
      .spyOn(ChessComAdapter.prototype, 'fetchGames')
      .mockRejectedValue(new UnknownPlatformUserError('CHESS_COM', 'ghost'));
    const findUnique = jest.fn().mockResolvedValue(null);
    const upsert = jest.fn();
    const svc = makeServiceWith({ platformAccount: { findUnique, upsert } });

    await expect(
      svc.syncGames('CHESS_COM', 'ghost', 'u1'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(upsert).not.toHaveBeenCalled();
    fetchGames.mockRestore();
  });

  it('reports Lichess being unreachable as a gateway error, not a bad token', async () => {
    const validate = jest
      .spyOn(LichessAdapter.prototype, 'validateToken')
      .mockRejectedValue(new Error('Lichess account check failed (503)'));
    const svc = makeServiceWith({ platformAccount: {} });

    await expect(
      svc.setToken('u1', 'LICHESS', 'bob', 'some-token'),
    ).rejects.toBeInstanceOf(BadGatewayException);
    validate.mockRestore();
  });
});
