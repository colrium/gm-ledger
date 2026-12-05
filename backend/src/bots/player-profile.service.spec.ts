import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PlayerProfileService } from './player-profile.service';
import type { EngineEvaluation } from '../engine/stockfish.service';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4_FEN = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

function game(index: number, overrides: Record<string, unknown> = {}) {
  return {
    id: `game_${index}`,
    pgn: '1. e4 e5 2. Nf3 Nc6',
    whiteUsername: 'rival',
    blackUsername: 'someone',
    whiteRating: 1600,
    blackRating: 1500,
    account: { lichessToken: null },
    analysis: null,
    ...overrides,
  };
}

function storedProfile(overrides: Record<string, unknown> = {}) {
  return {
    key: 'rival',
    scope: 'shared',
    username: 'rival',
    rating: 1600,
    gamesUsed: 6,
    openingTree: [],
    lossTable: { opening: [], middlegame: [], endgame: [] },
    generatedAt: new Date('2026-12-03T10:00:00.000Z'),
    ...overrides,
  };
}

function makeService(
  overrides: {
    games?: unknown[];
    importedGames?: unknown[];
    ownAccount?: unknown;
    ownerUsername?: string;
    profile?: unknown;
    sharedProfile?: unknown;
    importResult?: unknown;
  } = {},
) {
  const findMany = jest.fn();
  if (overrides.importedGames) {
    findMany
      .mockResolvedValueOnce(overrides.games ?? [])
      .mockResolvedValue(overrides.importedGames);
  } else {
    findMany.mockResolvedValue(overrides.games ?? []);
  }
  const prisma = {
    game: { findMany },
    platformAccount: {
      findFirst: jest.fn().mockResolvedValue(overrides.ownAccount ?? null),
      update: jest.fn().mockResolvedValue({}),
    },
    user: {
      findUnique: jest.fn().mockResolvedValue({
        username: overrides.ownerUsername ?? 'user_1',
      }),
    },
    playerProfile: {
      upsert: jest.fn().mockImplementation(({ create }) => ({
        ...create,
        generatedAt: new Date('2026-12-03T10:00:00.000Z'),
      })),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockImplementation(({ where }) => {
        const scope = where?.scope_key?.scope;
        return Promise.resolve(
          scope === 'shared'
            ? (overrides.sharedProfile ?? null)
            : (overrides.profile ?? null),
        );
      }),
      update: jest
        .fn()
        .mockImplementation(({ data }) =>
          Promise.resolve(storedProfile({ ...data, scope: 'user_1' })),
        ),
      delete: jest.fn().mockResolvedValue({}),
    },
    gameAnalysis: {
      findMany: jest.fn().mockResolvedValue([]),
    },
  };
  const stockfish = {
    evaluate: jest.fn().mockResolvedValue({
      depth: 10,
      bestMove: 'e2e4',
      lines: [
        { multipv: 1, cp: 30, move: 'e2e4' },
        { multipv: 2, cp: 20, move: 'd2d4' },
      ],
    } satisfies EngineEvaluation),
  };
  const analysis = { start: jest.fn().mockResolvedValue({}) };
  const platforms = {
    importRecentGames: jest.fn().mockResolvedValue(
      overrides.importResult ?? {
        platform: 'CHESS_COM',
        imported: 5,
        skipped: 0,
      },
    ),
  };
  const service = new PlayerProfileService(
    prisma as never,
    stockfish as never,
    analysis as never,
    platforms as never,
  );
  return { service, prisma, stockfish, analysis, platforms };
}

describe('PlayerProfileService.build', () => {
  it('needs a minimum sample and says how many games it found', async () => {
    const { service, prisma } = makeService({
      games: [game(1), game(2)],
      ownAccount: { id: 'account_1' },
    });

    await expect(service.build('user_1', 'rival')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.build('user_1', 'rival')).rejects.toThrow(/found 2/);
    expect(prisma.playerProfile.upsert).not.toHaveBeenCalled();
  });

  it('rejects an empty username before touching the database', async () => {
    const { service, prisma } = makeService();
    await expect(service.build('user_1', '  ')).rejects.toThrow(/1 to 40/);
    expect(prisma.game.findMany).not.toHaveBeenCalled();
  });

  it('imports the newest games when a rival has no archive yet', async () => {
    const { service, platforms, prisma } = makeService({
      games: [],
      importedGames: Array.from({ length: 5 }, (_, index) => game(index)),
    });

    const { bot, imported, platform } = await service.build('user_1', 'rival');

    expect(platforms.importRecentGames).toHaveBeenCalledWith('rival', 5);
    expect(imported).toBe(5);
    expect(platform).toBe('CHESS_COM');
    expect(bot.label).toBe('rival');
    expect(prisma.playerProfile.upsert.mock.calls[0][0].create).toMatchObject({
      scope: 'shared',
      userId: null,
    });
  });

  it('does not import a username that is one of the caller accounts', async () => {
    const { service, platforms } = makeService({
      games: Array.from({ length: 2 }, (_, index) => game(index)),
      ownAccount: { id: 'account_1' },
    });

    await expect(service.build('user_1', 'rival')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(platforms.importRecentGames).not.toHaveBeenCalled();
  });

  it('says so when neither platform knows the username', async () => {
    const { service } = makeService({
      games: [],
      importResult: { platform: null, imported: 0, skipped: 0 },
    });

    await expect(service.build('user_1', 'nobody')).rejects.toThrow(
      /No games found for nobody/,
    );
  });

  it('stores a shared bot for a rival with no linked account', async () => {
    const { service, prisma } = makeService({
      games: Array.from({ length: 6 }, (_, index) => game(index)),
    });

    const { bot } = await service.build('user_1', 'Rival');

    expect(bot).toMatchObject({ id: 'profile:rival', label: 'rival', rating: 1600 });
    expect(bot.description).toContain('Not their exact play');
    expect(bot.shared).toBe(true);
    expect(bot.editable).toBe(false);
    const stored = prisma.playerProfile.upsert.mock.calls[0][0];
    expect(stored.where).toEqual({ scope_key: { scope: 'shared', key: 'rival' } });
    expect(stored.create).toMatchObject({ userId: null, scope: 'shared' });
    expect(stored.create.openingTree).toContainEqual(
      expect.objectContaining({ fen: START_FEN, san: 'e4', count: 6 }),
    );
    expect(stored.create.gamesUsed).toBe(6);
  });

  it('reuses a shared bot another user already built', async () => {
    const { service, prisma } = makeService({
      sharedProfile: storedProfile(),
    });

    const { bot, queued, imported } = await service.build('user_2', 'rival');

    expect(bot.id).toBe('profile:rival');
    expect(bot.shared).toBe(true);
    expect(queued).toBe(0);
    expect(imported).toBe(0);
    expect(prisma.playerProfile.upsert).not.toHaveBeenCalled();
  });

  it('stores a personal bot for the caller own linked account', async () => {
    const { service, prisma } = makeService({
      games: Array.from({ length: 6 }, (_, index) => game(index)),
      ownAccount: { id: 'account_1' },
    });

    const { bot } = await service.build('user_1', 'Rival');

    expect(bot.editable).toBe(true);
    expect(bot.shared).toBe(false);
    const stored = prisma.playerProfile.upsert.mock.calls[0][0];
    expect(stored.where).toEqual({ scope_key: { scope: 'user_1', key: 'rival' } });
    expect(stored.create).toMatchObject({ userId: 'user_1', scope: 'user_1' });
  });

  it('moves a synced account used for a bot out of linked accounts', async () => {
    const { service, prisma } = makeService({
      games: Array.from({ length: 6 }, (_, index) => game(index)),
      ownAccount: { id: 'account_1' },
    });

    const { bot } = await service.build('user_1', 'rival');

    expect(prisma.platformAccount.update).toHaveBeenCalledWith({
      where: { id: 'account_1' },
      data: { purpose: 'BOT' },
    });
    expect(bot).toMatchObject({ shared: false, editable: true });
  });

  it("keeps the caller's own login as a synced account", async () => {
    const { service, prisma } = makeService({
      games: Array.from({ length: 6 }, (_, index) => game(index)),
      ownAccount: { id: 'account_1' },
      ownerUsername: 'Rival',
    });

    const { bot } = await service.build('user_1', 'Rival');

    expect(prisma.platformAccount.update).not.toHaveBeenCalled();
    expect(bot.shared).toBe(false);
  });

  it('starts analysis for unanalysed games, capped at 30', async () => {
    const games = Array.from({ length: 40 }, (_, index) => game(index));
    const { service, analysis } = makeService({ games });

    const { queued } = await service.build('user_1', 'rival');

    expect(queued).toBe(30);
    expect(analysis.start).toHaveBeenCalledTimes(30);
    // A bot build's runs are marked BOT, so they never write the player's
    // progress row or review queue from a rival's games.
    expect(analysis.start).toHaveBeenCalledWith('game_0', 12, 'user_1', 'BOT');
  });

  it('never analyses private (token-imported) rival games', async () => {
    const games = [
      ...Array.from({ length: 5 }, (_, index) => game(index)),
      ...Array.from({ length: 5 }, (_, index) =>
        game(10 + index, { account: { lichessToken: 'secret' } }),
      ),
    ];
    const { service, analysis } = makeService({ games });

    await service.build('user_1', 'rival');

    const startedIds = analysis.start.mock.calls.map((call) => call[0]);
    expect(startedIds).not.toContain('game_10');
    expect(startedIds).toHaveLength(5);
  });

  it('uses a completed analysis for the loss table and skips a running one', async () => {
    const { service, prisma, analysis } = makeService({
      games: [
        ...Array.from({ length: 5 }, (_, index) => game(index)),
        game(20, {
          analysis: {
            status: 'COMPLETED',
            moves: [
              { ply: 0, centipawnLoss: 0 },
              { ply: 1, centipawnLoss: 500 },
              { ply: 2, centipawnLoss: 40 },
            ],
          },
        }),
        game(21, {
          analysis: {
            status: 'RUNNING',
            moves: [{ ply: 0, centipawnLoss: 300 }],
          },
        }),
      ],
      ownAccount: { id: 'account_1' },
    });

    await service.build('user_1', 'rival');

    const stored = prisma.playerProfile.upsert.mock.calls[0][0].create;
    // Both moves at even plies are the rival's; the odd-ply 500 is the
    // opponent's and the running analysis is not used yet.
    expect(stored.lossTable.opening).toEqual([0, 40]);
    // The running game is still started, the completed one is not.
    expect(analysis.start.mock.calls.map((call) => call[0])).not.toContain(
      'game_20',
    );
  });

  it('waits for the analyses it started when the caller asks', async () => {
    const games = Array.from({ length: 5 }, (_, index) => game(index));
    const { service, prisma, analysis } = makeService({ games });
    prisma.gameAnalysis.findMany.mockResolvedValue(
      games.map((row) => ({ gameId: row.id, status: 'COMPLETED' })),
    );
    const progress = jest.fn();

    const { queued } = await service.build('user_1', 'rival', {
      awaitAnalyses: true,
      analysisProgress: progress,
    });

    expect(queued).toBe(5);
    expect(analysis.start).toHaveBeenCalledTimes(5);
    expect(progress).toHaveBeenCalledWith(5, 5);
  });
});

describe('PlayerProfileService.list', () => {
  it('reads the caller own bots and the shared ones', async () => {
    const { service, prisma } = makeService();
    prisma.playerProfile.findMany.mockResolvedValue([
      storedProfile({ scope: 'user_1', key: 'own' }),
      storedProfile({ key: 'rival' }),
    ]);

    const rows = await service.list('user_1');

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ id: 'profile:own', editable: true });
    expect(rows[1]).toMatchObject({ id: 'profile:rival', shared: true });
    expect(prisma.playerProfile.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { OR: [{ scope: 'user_1' }, { scope: 'shared' }] },
        take: 20,
      }),
    );
  });
});

describe('PlayerProfileService.play', () => {
  it('404s for a profile that was never built', async () => {
    const { service } = makeService();
    await expect(service.play('user_1', START_FEN, 'profile:rival')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('plays the caller own bot first', async () => {
    const { service } = makeService({
      profile: storedProfile({
        scope: 'user_1',
        openingTree: [{ fen: START_FEN, san: 'd4', count: 2 }],
      }),
    });

    const move = await service.play('user_1', START_FEN, 'profile:rival');

    expect(move.san).toBe('d4');
    expect(move.source).toBe('tree');
  });

  it('falls back to the shared bot when the caller has none', async () => {
    const { service, stockfish } = makeService({
      sharedProfile: storedProfile({
        openingTree: [{ fen: START_FEN, san: 'Qh5', count: 2 }],
        lossTable: { opening: [0], middlegame: [], endgame: [] },
      }),
    });

    const move = await service.play('user_1', START_FEN, 'profile:rival');

    expect(stockfish.evaluate).toHaveBeenCalledTimes(1);
    expect(stockfish.evaluate.mock.calls[0][0]).toMatchObject({
      limitStrength: { elo: 1600 },
      multiPv: 5,
    });
    expect(move.san).toBe('e4');
  });

  it('uses the engine past the opening plies, near the sampled loss', async () => {
    const { service, stockfish } = makeService({
      profile: storedProfile({
        scope: 'user_1',
        openingTree: [],
        // Zero loss makes the target the best score, so e5 (30) beats c5 (20).
        lossTable: { opening: [0], middlegame: [0], endgame: [0] },
      }),
    });
    jest.spyOn(Math, 'random').mockReturnValue(0);
    stockfish.evaluate.mockResolvedValue({
      depth: 10,
      bestMove: 'e7e5',
      lines: [
        { multipv: 1, cp: 30, move: 'e7e5' },
        { multipv: 2, cp: 20, move: 'c7c5' },
      ],
    });

    const move = await service.play('user_1', AFTER_E4_FEN, 'profile:rival');

    expect(move.san).toBe('e5');
    expect(move.source).toBe('engine');
    jest.restoreAllMocks();
  });

  it('rejects an illegal FEN', async () => {
    const { service } = makeService({ profile: storedProfile() });
    await expect(service.play('user_1', 'not-a-fen', 'profile:rival')).rejects.toThrow(
      /legal position/,
    );
  });

  it('fails loudly when the engine returns no legal move', async () => {
    const { service, stockfish } = makeService({ profile: storedProfile() });
    stockfish.evaluate.mockResolvedValue({
      depth: 10,
      bestMove: 'a1a8',
      lines: [{ multipv: 1, cp: 10, move: 'a1a8' }],
    });

    await expect(
      service.play('user_1', START_FEN, 'profile:rival'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});

describe('PlayerProfileService.rename / remove', () => {
  it('renames a bot the caller built', async () => {
    const { service, prisma } = makeService({
      profile: storedProfile({ id: 'profile_1', scope: 'user_1' }),
    });

    const { bot } = await service.rename('user_1', 'rival', 'Rival (club)');

    expect(bot.label).toBe('Rival (club)');
    expect(prisma.playerProfile.update).toHaveBeenCalledWith({
      where: { id: 'profile_1' },
      data: { username: 'Rival (club)' },
    });
  });

  it('refuses to edit a shared bot', async () => {
    const { service, prisma } = makeService({
      sharedProfile: storedProfile({ id: 'profile_2' }),
    });

    await expect(
      service.rename('user_1', 'rival', 'Mine now'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.remove('user_1', 'rival')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.playerProfile.delete).not.toHaveBeenCalled();
  });

  it('deletes a bot the caller built', async () => {
    const { service, prisma } = makeService({
      profile: storedProfile({ id: 'profile_1', scope: 'user_1' }),
    });

    expect(await service.remove('user_1', 'rival')).toEqual({ deleted: true });
    expect(prisma.playerProfile.delete).toHaveBeenCalledWith({
      where: { id: 'profile_1' },
    });
  });

  it('404s an unknown bot', async () => {
    const { service } = makeService();
    await expect(
      service.remove('user_1', 'nobody'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
