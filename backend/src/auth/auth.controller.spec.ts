import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import type { AuthenticatedRequest } from './auth.guard';
import { hashPassword, verifyPassword } from './password';
import { LockoutService } from './lockout.service';
import { TwoFactorService } from './two-factor.service';
import { hashRecoveryCode, RECOVERY_CODE_PATTERN } from './recovery';

type UserRow = {
  id: string;
  username: string | null;
  email: string | null;
  name: string | null;
  timezone: string;
  role: 'USER' | 'ADMIN';
  disabled: boolean;
  disabledReason: string | null;
  deletedAt: Date | null;
  tokenVersion: number;
  passwordHash: string | null;
};

const REQUEST = {
  user: { id: 'user-1', username: 'club-player', email: null },
} as AuthenticatedRequest;

function makeController() {
  const prisma = {
    user: {
      findUnique: jest.fn<Promise<UserRow | null>, [unknown]>(),
      create: jest.fn<Promise<UserRow>, [unknown]>(),
      update: jest.fn<Promise<Partial<UserRow>>, [unknown]>(),
    },
    passwordRecovery: {
      create: jest.fn<Promise<unknown>, [unknown]>(),
      updateMany: jest.fn<Promise<{ count: number }>, [unknown]>(),
      findFirst: jest.fn<Promise<{ id: string } | null>, [unknown]>(),
    },
    invite: {
      updateMany: jest
        .fn<Promise<{ count: number }>, [unknown]>()
        .mockResolvedValue({ count: 1 }),
      update: jest.fn<Promise<unknown>, [unknown]>(),
    },
    loginAttempt: {
      findUnique: jest.fn<Promise<unknown>, [unknown]>(),
      upsert: jest
        .fn<Promise<{ failedCount: number }>, [unknown]>()
        .mockResolvedValue({ failedCount: 1 }),
      update: jest.fn<Promise<unknown>, [unknown]>(),
      deleteMany: jest.fn<Promise<{ count: number }>, [unknown]>(),
    },
  };
  const withTransaction = {
    ...prisma,
    $transaction: jest.fn(
      async (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma),
    ),
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const auth = new AuthService({ authSecret: 'test-secret', authTokenTtlHours: 1 } as any);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const lockout = new LockoutService(withTransaction as any);
  const twoFactor = new TwoFactorService(withTransaction as any, auth);
  const controller = new AuthController(
    auth,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    withTransaction as any,
    lockout,
    twoFactor,
  );
  return { controller, prisma: withTransaction, auth };
}

function user(overrides: Partial<UserRow> = {}): UserRow {
  return {
    id: 'user-1',
    username: 'club-player',
    email: null,
    name: null,
    timezone: 'UTC',
    role: 'USER',
    disabled: false,
    disabledReason: null,
    deletedAt: null,
    tokenVersion: 0,
    passwordHash: null,
    ...overrides,
  };
}

describe('AuthController username/password', () => {
  it('registers a lowercased username and never returns the password hash', async () => {
    const { controller, prisma, auth } = makeController();
    prisma.user.create.mockImplementation(async (args: unknown) => {
      const data = (args as { data: Partial<UserRow> }).data;
      return user({
        username: data.username ?? null,
        email: data.email ?? null,
        passwordHash: data.passwordHash ?? null,
      });
    });

    const result = await controller.register({
      username: '  Club-Player ',
      password: 'hunter2-hunter2',
    });

    expect(prisma.user.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        username: 'club-player',
        passwordHash: expect.stringMatching(/^scrypt\$/),
      }),
    });
    expect(result.user).toEqual({
      id: 'user-1',
      username: 'club-player',
      email: null,
      name: null,
      timezone: 'UTC',
      role: 'USER',
    });
    expect(JSON.stringify(result)).not.toContain('hunter2');
    expect(auth.verify(result.token)).toEqual({ userId: 'user-1', version: 0 });
  });

  it('rejects a taken username with 409', async () => {
    const { controller, prisma } = makeController();
    prisma.user.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );

    await expect(
      controller.register({ username: 'club-player', password: 'hunter2-hunter2' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('names the email when that unique field collided', async () => {
    const { controller, prisma } = makeController();
    prisma.user.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
        meta: { target: ['email'] },
      }),
    );

    await expect(
      controller.register({
        username: 'club-player',
        password: 'hunter2-hunter2',
        email: 'taken@example.com',
      }),
    ).rejects.toThrow('That email is already in use.');
  });

  it('logs in with the right password', async () => {
    const { controller, prisma } = makeController();
    prisma.user.findUnique.mockResolvedValue(
      user({ passwordHash: hashPassword('hunter2-hunter2') }),
    );

    const result = await controller.login({
      username: 'CLUB-PLAYER',
      password: 'hunter2-hunter2',
    });

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { username: 'club-player' },
    });
    if ('mfaRequired' in result) {
      throw new Error('the seeded user must not need a second factor');
    }
    expect(result.user.username).toBe('club-player');
    expect(result.token).toMatch(/^gml\./);
  });

  it('gives one error for an unknown user and for a wrong password', async () => {
    const { controller, prisma } = makeController();
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(
      controller.login({ username: 'nobody', password: 'hunter2-hunter2' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    prisma.user.findUnique.mockResolvedValue(
      user({ passwordHash: hashPassword('right-password') }),
    );

    await expect(
      controller.login({ username: 'club-player', password: 'wrong-password' }),
    ).rejects.toThrow('Wrong username or password.');
  });

  it('refuses a disabled account after the right password with 403', async () => {
    const { controller, prisma } = makeController();
    prisma.user.findUnique.mockResolvedValue(
      user({ passwordHash: hashPassword('hunter2-hunter2'), disabled: true }),
    );

    await expect(
      controller.login({ username: 'club-player', password: 'hunter2-hunter2' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('refuses a locked username before checking the password', async () => {
    const { controller, prisma } = makeController();
    prisma.loginAttempt.findUnique.mockResolvedValue({
      lockedUntil: new Date(Date.now() + 60_000),
    });

    await expect(
      controller.login({ username: 'club-player', password: 'hunter2-hunter2' }),
    ).rejects.toThrow(/Too many attempts\. Try again in 1 minute\./);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('counts a wrong password and clears it on success', async () => {
    const { controller, prisma } = makeController();
    prisma.user.findUnique.mockResolvedValue(
      user({ passwordHash: hashPassword('right-password') }),
    );

    await expect(
      controller.login({ username: 'club-player', password: 'wrong-password' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.loginAttempt.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { username: 'club-player' } }),
    );

    prisma.user.findUnique.mockResolvedValue(
      user({ passwordHash: hashPassword('right-password') }),
    );
    await controller.login({
      username: 'club-player',
      password: 'right-password',
    });
    expect(prisma.loginAttempt.deleteMany).toHaveBeenCalledWith({
      where: { username: 'club-player' },
    });
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { lastLoginAt: expect.any(Date) },
    });
  });

  it('refuses an archived account after the right password', async () => {
    const { controller, prisma } = makeController();
    prisma.user.findUnique.mockResolvedValue(
      user({
        passwordHash: hashPassword('hunter2-hunter2'),
        deletedAt: new Date(),
      }),
    );

    await expect(
      controller.login({ username: 'club-player', password: 'hunter2-hunter2' }),
    ).rejects.toThrow('This account has been deleted.');
  });

  it("names the admin's reason when a disabled account logs in", async () => {
    const { controller, prisma } = makeController();
    prisma.user.findUnique.mockResolvedValue(
      user({
        passwordHash: hashPassword('hunter2-hunter2'),
        disabled: true,
        disabledReason: 'Chargeback',
      }),
    );

    await expect(
      controller.login({ username: 'club-player', password: 'hunter2-hunter2' }),
    ).rejects.toThrow('This account has been disabled: Chargeback.');
  });
});

describe('AuthController profile', () => {
  it('updates the display name and lowercases the email', async () => {
    const { controller, prisma } = makeController();
    prisma.user.update.mockResolvedValue({
      id: 'user-1',
      username: 'club-player',
      email: 'me@example.com',
      name: 'Club Player',
      timezone: 'UTC',
    });

    const result = await controller.updateProfile(
      { name: '  Club Player ', email: ' Me@Example.com ' },
      REQUEST,
    );

    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { name: 'Club Player', email: 'me@example.com' },
      select: {
        id: true,
        username: true,
        email: true,
        name: true,
        timezone: true,
        role: true,
      },
    });
    expect(result.name).toBe('Club Player');
  });

  it('clears the name when it is sent empty', async () => {
    const { controller, prisma } = makeController();
    prisma.user.update.mockResolvedValue(user({ name: null }));

    await controller.updateProfile({ name: '   ' }, REQUEST);

    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { name: null } }),
    );
  });

  it('refuses an empty update rather than writing nothing', async () => {
    const { controller, prisma } = makeController();

    await expect(controller.updateProfile({}, REQUEST)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('reports a taken email as 409', async () => {
    const { controller, prisma } = makeController();
    prisma.user.update.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
        meta: { target: ['email'] },
      }),
    );

    await expect(
      controller.updateProfile({ email: 'taken@example.com' }, REQUEST),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('AuthController password change', () => {
  it('rejects the wrong current password without touching the row', async () => {
    const { controller, prisma } = makeController();
    prisma.user.findUnique.mockResolvedValue(
      user({ passwordHash: hashPassword('right-password') }),
    );

    await expect(
      controller.changePassword(
        { currentPassword: 'wrong-password', newPassword: 'new-password-1' },
        REQUEST,
      ),
    ).rejects.toThrow('Current password is incorrect.');
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('stores the new hash, bumps the version and returns a new session', async () => {
    const { controller, prisma, auth } = makeController();
    const update = { id: 'user-1', username: 'club-player', email: null, name: null, timezone: 'UTC', tokenVersion: 3 };
    prisma.user.findUnique.mockResolvedValue(
      user({ passwordHash: hashPassword('right-password'), tokenVersion: 2 }),
    );
    prisma.user.update.mockResolvedValue(update);

    const result = await controller.changePassword(
      { currentPassword: 'right-password', newPassword: 'new-password-1' },
      REQUEST,
    );

    const call = prisma.user.update.mock.calls[0][0] as {
      data: { passwordHash: string; tokenVersion: unknown };
    };
    expect(call.data.tokenVersion).toEqual({ increment: 1 });
    expect(verifyPassword('new-password-1', call.data.passwordHash)).toBe(true);
    expect(auth.verify(result.token)).toEqual({ userId: 'user-1', version: 3 });
  });
});

describe('AuthController recovery', () => {
  it('burns the previous unused code and returns the new one once', async () => {
    const { controller, prisma } = makeController();
    prisma.passwordRecovery.updateMany.mockResolvedValue({ count: 1 });
    prisma.passwordRecovery.create.mockResolvedValue({});

    const { code, expiresAt } = await controller.issueRecoveryCode(REQUEST);

    expect(code).toMatch(RECOVERY_CODE_PATTERN);
    expect(prisma.passwordRecovery.updateMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', usedAt: null },
      data: { usedAt: expect.any(Date) as unknown as Date },
    });
    expect(prisma.passwordRecovery.create).toHaveBeenCalledWith({
      data: {
        userId: 'user-1',
        codeHash: hashRecoveryCode(code),
        expiresAt: expect.any(Date) as unknown as Date,
      },
    });
    // The plaintext code is never stored.
    expect(JSON.stringify(prisma.passwordRecovery.create.mock.calls)).not.toContain(
      code,
    );
    const ttl = new Date(expiresAt).getTime() - Date.now();
    expect(ttl).toBeGreaterThan(29 * 60_000);
    expect(ttl).toBeLessThanOrEqual(30 * 60_000);
  });

  it('resets the password with a live code and ends older sessions', async () => {
    const { controller, prisma, auth } = makeController();
    prisma.user.findUnique.mockResolvedValue(user({ id: 'user-1' }));
    prisma.passwordRecovery.findFirst.mockResolvedValue({ id: 'rec-1' });
    prisma.passwordRecovery.updateMany.mockResolvedValue({ count: 1 });
    prisma.user.update.mockResolvedValue({
      id: 'user-1',
      username: 'club-player',
      email: null,
      name: null,
      timezone: 'UTC',
      tokenVersion: 1,
    });

    const result = await controller.recover({
      username: ' CLUB-PLAYER ',
      code: 'K7M2QP4XZR',
      newPassword: 'new-password-1',
    });

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { username: 'club-player' },
      select: { id: true },
    });
    expect(prisma.passwordRecovery.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: 'user-1',
          codeHash: hashRecoveryCode('K7M2QP4XZR'),
          usedAt: null,
          expiresAt: { gt: expect.any(Date) as unknown as Date },
        }),
      }),
    );
    const call = prisma.user.update.mock.calls[0][0] as {
      data: { passwordHash: string; tokenVersion: unknown };
    };
    expect(call.data.tokenVersion).toEqual({ increment: 1 });
    expect(verifyPassword('new-password-1', call.data.passwordHash)).toBe(true);
    expect(auth.verify(result.token)).toEqual({ userId: 'user-1', version: 1 });
  });

  it('refuses an unknown user, a wrong code and another user’s code alike', async () => {
    const { controller, prisma } = makeController();
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(
      controller.recover({
        username: 'nobody',
        code: 'K7M2QP4XZR',
        newPassword: 'new-password-1',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    prisma.user.findUnique.mockResolvedValue(user({ id: 'user-1' }));
    prisma.passwordRecovery.findFirst.mockResolvedValue(null);

    await expect(
      controller.recover({
        username: 'club-player',
        code: 'K7M2QP4XZR',
        newPassword: 'new-password-1',
      }),
    ).rejects.toThrow('That recovery code is invalid or has expired.');
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('lets only one request redeem a code', async () => {
    const { controller, prisma } = makeController();
    prisma.user.findUnique.mockResolvedValue(user({ id: 'user-1' }));
    prisma.passwordRecovery.findFirst.mockResolvedValue({ id: 'rec-1' });
    // Another request claimed it between the read and the claim.
    prisma.passwordRecovery.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      controller.recover({
        username: 'club-player',
        code: 'K7M2QP4XZR',
        newPassword: 'new-password-1',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
});

describe('AuthController invite-only registration', () => {
  const original = process.env.REGISTRATION_MODE;

  afterEach(() => {
    if (original === undefined) delete process.env.REGISTRATION_MODE;
    else process.env.REGISTRATION_MODE = original;
  });

  it('requires a code in invite mode', async () => {
    process.env.REGISTRATION_MODE = 'invite';
    const { controller, prisma } = makeController();

    await expect(
      controller.register({
        username: 'new-player',
        password: 'hunter2-hunter2',
      }),
    ).rejects.toThrow('This server is invite only.');
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('ignores the field in open mode', async () => {
    const { controller, prisma } = makeController();
    prisma.user.create.mockResolvedValue(user());

    await expect(
      controller.register({
        username: 'club-player',
        password: 'hunter2-hunter2',
        invite: 'NOT-A-CODE',
      }),
    ).resolves.toBeDefined();
    expect(prisma.invite.updateMany).not.toHaveBeenCalled();
  });

  it('claims a fresh code and links the account', async () => {
    process.env.REGISTRATION_MODE = 'invite';
    const { controller, prisma } = makeController();
    prisma.user.create.mockResolvedValue(user());

    await controller.register({
      username: 'new-player',
      password: 'hunter2-hunter2',
      invite: ' k7m2qp4xzr9a ',
    });

    expect(prisma.invite.updateMany).toHaveBeenCalledWith({
      where: { code: 'K7M2QP4XZR9A', usedAt: null },
      data: { usedAt: expect.any(Date) },
    });
    expect(prisma.invite.update).toHaveBeenCalledWith({
      where: { code: 'K7M2QP4XZR9A' },
      data: { usedById: 'user-1' },
    });
  });

  it('creates no account for a used code', async () => {
    process.env.REGISTRATION_MODE = 'invite';
    const { controller, prisma } = makeController();
    prisma.invite.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      controller.register({
        username: 'new-player',
        password: 'hunter2-hunter2',
        invite: 'K7M2QP4XZR9A',
      }),
    ).rejects.toThrow('That invite code is invalid or already used.');
    expect(prisma.user.create).not.toHaveBeenCalled();
  });
});
