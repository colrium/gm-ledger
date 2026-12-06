import {
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { hashPassword } from './password';
import { encryptSecret } from './secret-box';
import { totpCode } from './totp';
import { TwoFactorService } from './two-factor.service';

// The fixture below encrypts at module load, so the key must be set first.
process.env.TOTP_SECRET_KEY = 'a'.repeat(64);

function makeService() {
  const prisma = {
    user: {
      findUnique: jest.fn<Promise<unknown>, [unknown]>(),
      update: jest.fn<Promise<unknown>, [unknown]>().mockResolvedValue({}),
    },
    totpChallenge: {
      create: jest.fn<Promise<unknown>, [unknown]>().mockResolvedValue({}),
      updateMany: jest
        .fn<Promise<{ count: number }>, [unknown]>()
        .mockResolvedValue({ count: 1 }),
      deleteMany: jest
        .fn<Promise<{ count: number }>, [unknown]>()
        .mockResolvedValue({ count: 0 }),
    },
    totpRecoveryCode: {
      createMany: jest
        .fn<Promise<{ count: number }>, [unknown]>()
        .mockResolvedValue({ count: 10 }),
      updateMany: jest
        .fn<Promise<{ count: number }>, [unknown]>()
        .mockResolvedValue({ count: 0 }),
      deleteMany: jest
        .fn<Promise<{ count: number }>, [unknown]>()
        .mockResolvedValue({ count: 0 }),
    },
    $transaction: jest.fn(
      async (input: unknown): Promise<unknown> =>
        Array.isArray(input)
          ? Promise.all(input)
          : (input as (tx: never) => Promise<unknown>)({} as never),
    ),
  };
  const auth = {
    issueChallenge: jest.fn().mockReturnValue({
      token: 'gmlmfa.user-1.j.sig',
      jti: 'j'.repeat(32),
      expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
    }),
    verifyChallenge: jest
      .fn()
      .mockReturnValue({ userId: 'user-1', jti: 'j'.repeat(32) }),
  };
  return {
    service: new TwoFactorService(prisma as never, auth as never),
    prisma,
    auth,
  };
}

describe('TwoFactorService enrollment', () => {
  beforeAll(() => {
    process.env.TOTP_SECRET_KEY = 'a'.repeat(64);
  });

  afterAll(() => {
    delete process.env.TOTP_SECRET_KEY;
  });

  it('starts enrollment with an encrypted secret and an otpauth URL', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue({
      username: 'club-player',
      totpEnabledAt: null,
    });

    const result = await service.start('user-1');

    expect(result.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(result.otpauthUrl).toContain(`secret=${result.secret}`);
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: {
        totpSecret: expect.stringMatching(/^v1\./),
        totpLastStep: null,
      },
    });
  });

  it('refuses to start twice while enrolled', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue({
      username: 'club-player',
      totpEnabledAt: new Date(),
    });

    await expect(service.start('user-1')).rejects.toThrow(
      'Two-factor authentication is already on.',
    );
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('confirms with a current code and returns ten recovery codes', async () => {
    const { service, prisma } = makeService();
    const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
    prisma.user.findUnique.mockResolvedValue({
      totpEnabledAt: null,
      totpSecret: encryptSecret(secret),
    });

    const result = await service.confirm(
      'user-1',
      totpCode(secret, Date.now()),
    );

    expect(result.recoveryCodes).toHaveLength(10);
    expect(new Set(result.recoveryCodes).size).toBe(10);
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { totpEnabledAt: expect.any(Date), totpLastStep: null },
    });
    expect(prisma.totpRecoveryCode.createMany).toHaveBeenCalledWith({
      data: expect.arrayContaining([
        { userId: 'user-1', codeHash: expect.any(String) },
      ]),
    });
  });

  it('refuses a wrong confirmation code and writes nothing', async () => {
    const { service, prisma } = makeService();
    const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
    prisma.user.findUnique.mockResolvedValue({
      totpEnabledAt: null,
      totpSecret: encryptSecret(secret),
    });

    await expect(service.confirm('user-1', '000000')).rejects.toThrow(
      'That code is invalid.',
    );
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.totpRecoveryCode.createMany).not.toHaveBeenCalled();
  });
});

describe('TwoFactorService login challenge', () => {
  beforeAll(() => {
    process.env.TOTP_SECRET_KEY = 'a'.repeat(64);
  });

  afterAll(() => {
    delete process.env.TOTP_SECRET_KEY;
  });

  const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
  const sessionUser = {
    id: 'user-1',
    username: 'club-player',
    email: null,
    name: null,
    timezone: 'UTC',
    role: 'USER',
    tokenVersion: 0,
    disabled: false,
    disabledReason: null,
    deletedAt: null,
    totpEnabledAt: new Date(),
    totpSecret: encryptSecret(secret),
    totpLastStep: null,
  };

  it('issues a challenge row for an enrolled user', async () => {
    const { service, prisma } = makeService();

    const result = await service.beginLogin('user-1');

    expect(result.mfaRequired).toBe(true);
    expect(prisma.totpChallenge.create).toHaveBeenCalledWith({
      data: {
        id: 'j'.repeat(32),
        userId: 'user-1',
        expiresAt: expect.any(Date),
      },
    });
  });

  it('completes the login with a current code', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue(sessionUser);

    const result = await service.completeLogin(
      'token',
      totpCode(secret, Date.now()),
    );

    expect(result).toMatchObject({ id: 'user-1', username: 'club-player' });
    expect(prisma.totpChallenge.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ usedAt: null }),
      }),
    );
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { lastLoginAt: expect.any(Date) },
    });
  });

  it('accepts a recovery code once in place of the TOTP code', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue(sessionUser);
    prisma.totpRecoveryCode.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.completeLogin('token', 'K7M2QP4XZR');

    expect(result.id).toBe('user-1');
    expect(prisma.totpRecoveryCode.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ usedAt: null }) }),
    );
  });

  it('refuses a used or unknown recovery code', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue(sessionUser);

    await expect(
      service.completeLogin('token', 'K7M2QP4XZR'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('refuses a challenge that was already used', async () => {
    const { service, prisma } = makeService();
    prisma.totpChallenge.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.completeLogin('token', totpCode(secret, Date.now())),
    ).rejects.toThrow('That challenge has expired: sign in again.');
  });

  it('refuses a replayed TOTP step', async () => {
    const { service, prisma } = makeService();
    const now = Date.now();
    const step = Math.floor(now / 1000 / 30);
    prisma.user.findUnique.mockResolvedValue({
      ...sessionUser,
      totpLastStep: step,
    });

    await expect(
      service.completeLogin('token', totpCode(secret, now)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('refuses an archived user after the challenge', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue({
      ...sessionUser,
      deletedAt: new Date(),
    });

    await expect(
      service.completeLogin('token', totpCode(secret, Date.now())),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('TwoFactorService disable', () => {
  beforeAll(() => {
    process.env.TOTP_SECRET_KEY = 'a'.repeat(64);
  });

  afterAll(() => {
    delete process.env.TOTP_SECRET_KEY;
  });

  it('disables with the password plus a current code', async () => {
    const { service, prisma } = makeService();
    const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
    prisma.user.findUnique.mockResolvedValue({
      passwordHash: hashPassword('hunter2-hunter2'),
      totpEnabledAt: new Date(),
      totpSecret: encryptSecret(secret),
      totpLastStep: null,
    });

    await expect(
      service.disable(
        'user-1',
        'hunter2-hunter2',
        totpCode(secret, Date.now()),
      ),
    ).resolves.toEqual({ enabled: false });

    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { totpSecret: null, totpEnabledAt: null, totpLastStep: null },
    });
    expect(prisma.totpRecoveryCode.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
    });
  });

  it('refuses a wrong password before the code', async () => {
    const { service, prisma } = makeService();
    prisma.user.findUnique.mockResolvedValue({
      passwordHash: hashPassword('hunter2-hunter2'),
      totpEnabledAt: new Date(),
      totpSecret: encryptSecret('JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP'),
      totpLastStep: null,
    });

    await expect(
      service.disable('user-1', 'wrong-password', '123456'),
    ).rejects.toThrow('Wrong password.');
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
});
