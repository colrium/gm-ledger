import { BadRequestException } from '@nestjs/common';
import {
  accuracyPercent,
  decideLevel,
  issueBlindfoldToken,
  nonKingCount,
  pickBlindfoldCandidate,
  placementsError,
  scoreBlindfold,
  trimBookPosition,
  verifyBlindfoldToken,
  visionResultError,
} from './vision';
import { VisionService } from './vision.service';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const SMALL = '4k3/8/8/3q4/8/5N2/8/4K2R w - - 0 1';

describe('vision result validation', () => {
  const base = {
    drill: 'COORDINATES' as const,
    level: 1,
    mode: 'TIMED' as const,
    attempts: 20,
    correct: 18,
    durationMs: 30_000,
  };

  it('accepts a plausible run and recomputes accuracy server side', () => {
    expect(visionResultError(base)).toBeNull();
    expect(accuracyPercent(18, 20)).toBe(90);
    expect(accuracyPercent(0, 0)).toBeNull();
  });

  it('rejects correct above attempts and out of range levels', () => {
    expect(visionResultError({ ...base, correct: 21 })).toMatch(/correct/);
    expect(visionResultError({ ...base, level: 6 })).toMatch(/level/);
    expect(visionResultError({ ...base, level: 0 })).toMatch(/level/);
  });

  it('rejects impossible correct-per-second rates', () => {
    expect(
      visionResultError({ ...base, attempts: 100, correct: 100, durationMs: 1_000 }),
    ).toMatch(/not humanly possible/);
    expect(
      visionResultError({ ...base, durationMs: 0 }),
    ).toMatch(/duration/);
  });

  it('bounds attempts and duration per drill', () => {
    expect(visionResultError({ ...base, attempts: 301, correct: 10 })).toMatch(
      /above the COORDINATES limit/,
    );
    expect(
      visionResultError({ ...base, durationMs: 600_001 }),
    ).toMatch(/above the COORDINATES limit/);
    expect(
      visionResultError({
        ...base,
        drill: 'KNIGHT_PATH',
        attempts: 3,
        correct: 2,
        durationMs: 60_000,
      }),
    ).toBeNull();
  });
});

describe('vision level decisions', () => {
  const run = (level: number, attempts: number, correct: number) => ({
    level,
    attempts,
    correct,
  });

  it('promotes after three runs averaging at least 90%', () => {
    const rows = [run(1, 10, 9), run(1, 10, 10), run(1, 10, 9)];
    expect(decideLevel('COORDINATES', rows).recommendedLevel).toBe(2);
  });

  it('does not promote below the minimum total attempts', () => {
    const rows = [run(1, 2, 2), run(1, 2, 2), run(1, 2, 2)];
    expect(decideLevel('COORDINATES', rows).recommendedLevel).toBe(1);
  });

  it('demotes one step after three runs under 60%', () => {
    const rows = [
      run(1, 10, 10),
      run(1, 10, 10),
      run(1, 10, 10),
      run(2, 10, 5),
      run(2, 10, 4),
      run(2, 10, 5),
    ];
    expect(decideLevel('COORDINATES', rows).recommendedLevel).toBe(1);
  });

  it('ignores runs played at other levels when deciding the current one', () => {
    const rows = [run(3, 10, 10), run(3, 10, 10), run(3, 10, 10)];
    const state = decideLevel('COORDINATES', rows);
    expect(state.recommendedLevel).toBe(1);
    expect(state.rule).toContain('Pass level 1');
  });

  it('caps promotion at level 5 and states the rule honestly', () => {
    const rows = Array.from({ length: 15 }, () => run(1, 10, 10));
    // Runs above level 1 are ignored by the ladder, so build the climb fully.
    const climb = [
      run(1, 10, 10), run(1, 10, 10), run(1, 10, 10),
      run(2, 10, 10), run(2, 10, 10), run(2, 10, 10),
      run(3, 10, 10), run(3, 10, 10), run(3, 10, 10),
      run(4, 10, 10), run(4, 10, 10), run(4, 10, 10),
      run(5, 10, 10), run(5, 10, 10), run(5, 10, 10),
    ];
    expect(decideLevel('COORDINATES', climb).recommendedLevel).toBe(5);
    expect(decideLevel('COORDINATES', climb).nextLevel).toBeNull();
    expect(decideLevel('COORDINATES', rows).recommendedLevel).toBe(2);
  });
});

describe('blindfold scoring and tokens', () => {
  it('counts pieces through chess.js', () => {
    expect(nonKingCount(START)).toBe(30);
    expect(nonKingCount(SMALL)).toBe(3);
  });

  it('scores correct, missing and extra placements', () => {
    const diff = scoreBlindfold(SMALL, [
      { square: 'e8', color: 'b', type: 'k' },
      { square: 'e1', color: 'w', type: 'k' },
      { square: 'd5', color: 'b', type: 'q' },
      { square: 'a1', color: 'w', type: 'r' },
    ]);
    expect(diff.total).toBe(5);
    expect(diff.correct).toHaveLength(3);
    expect(diff.missing.map((p) => p.square)).toEqual(['f3', 'h1']);
    expect(diff.extra.map((p) => p.square)).toEqual(['a1']);
  });

  it('counts a wrong piece on a target square as extra and missing', () => {
    const diff = scoreBlindfold(SMALL, [
      { square: 'd5', color: 'b', type: 'r' },
    ]);
    expect(diff.correct).toHaveLength(0);
    expect(diff.missing.map((p) => p.square)).toContain('d5');
    expect(diff.extra.map((p) => p.square)).toEqual(['d5']);
  });

  it('rejects duplicate and malformed placements', () => {
    expect(
      placementsError([
        { square: 'e4', color: 'w', type: 'p' },
        { square: 'e4', color: 'b', type: 'p' },
      ]),
    ).toMatch(/used twice/);
    expect(
      placementsError([{ square: 'z9', color: 'w', type: 'p' }]),
    ).toMatch(/square/);
  });

  it('issues and verifies a token, and rejects tamper and expiry', () => {
    const now = 1_700_000_000_000;
    const token = issueBlindfoldToken(
      'test-secret',
      { fen: SMALL, level: 2, userId: 'user-1' },
      now,
    );
    expect(verifyBlindfoldToken('test-secret', token, now)).toMatchObject({
      fen: SMALL,
      level: 2,
      userId: 'user-1',
    });
    const tampered = `${token.slice(0, -1)}${token.endsWith('0') ? '1' : '0'}`;
    expect(verifyBlindfoldToken('test-secret', tampered, now)).toBeNull();
    expect(verifyBlindfoldToken('other-secret', token, now)).toBeNull();
    expect(
      verifyBlindfoldToken('test-secret', token, now + 16 * 60_000),
    ).toBeNull();
  });

  it('picks the candidate closest to the level piece count', () => {
    const picked = pickBlindfoldCandidate(
      [
        { fen: START, source: 'big' },
        { fen: SMALL, source: 'small' },
      ],
      4,
      0,
    );
    expect(picked?.source).toBe('small');
    expect(pickBlindfoldCandidate([], 4, 0)).toBeNull();
  });

  it('trims a book position to the level count through chess.js', () => {
    const fen = trimBookPosition(START, 4, 0);
    expect(fen).not.toBeNull();
    expect(nonKingCount(fen as string)).toBe(4);
  });
});

describe('vision service storage', () => {
  function serviceWithPrisma(prisma: Record<string, unknown>) {
    const config = { authSecret: 'test-secret' } as never;
    return new VisionService(prisma as never, config);
  }

  it('rejects an impossible run before storing', async () => {
    const create = jest.fn();
    const service = serviceWithPrisma({
      visionResult: { create, findMany: jest.fn().mockResolvedValue([]) },
    });
    await expect(
      service.storeResult('user-1', {
        drill: 'COORDINATES',
        level: 1,
        mode: 'TIMED',
        attempts: 100,
        correct: 100,
        durationMs: 1_000,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(create).not.toHaveBeenCalled();
  });

  it('scores a blindfold attempt from the token fen only', async () => {
    const create = jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'row-1',
      createdAt: new Date(),
      ...data,
    }));
    const service = serviceWithPrisma({
      visionResult: {
        create,
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
    });
    const token = issueBlindfoldToken(
      'test-secret',
      { fen: SMALL, level: 1, userId: 'user-1' },
      Date.now(),
    );
    const outcome = await service.blindfoldAttempt('user-1', {
      token,
      placements: [
        { square: 'e8', color: 'b', type: 'k' },
        { square: 'e1', color: 'w', type: 'k' },
        { square: 'd5', color: 'b', type: 'q' },
      ],
    });
    expect(outcome.diff.correct).toHaveLength(3);
    expect(outcome.result).toMatchObject({
      drill: 'BLINDFOLD',
      attempts: 5,
      correct: 3,
      accuracy: 60,
    });
    await expect(
      service.blindfoldAttempt('user-2', { token, placements: [] }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
