import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { hashPassword } from './password';

type UserRow = {
  id: string;
  username: string | null;
  email: string | null;
  passwordHash: string | null;
};

function makeController() {
  const prisma = {
    user: {
      findUnique: jest.fn<Promise<UserRow | null>, [unknown]>(),
      create: jest.fn<Promise<UserRow>, [unknown]>(),
    },
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const auth = new AuthService({ authSecret: 'test-secret', authTokenTtlHours: 1 } as any);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const controller = new AuthController(auth, prisma as any);
  return { controller, prisma, auth };
}

describe('AuthController username/password', () => {
  it('registers a lowercased username and never returns the password hash', async () => {
    const { controller, prisma, auth } = makeController();
    prisma.user.create.mockImplementation(async (args: unknown) => {
      const data = (args as { data: Partial<UserRow> }).data;
      return {
        id: 'user-1',
        username: data.username ?? null,
        email: data.email ?? null,
        passwordHash: data.passwordHash ?? null,
      };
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
    });
    expect(JSON.stringify(result)).not.toContain('hunter2');
    expect(auth.verify(result.token)).toEqual({ userId: 'user-1' });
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
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      username: 'club-player',
      email: null,
      passwordHash: hashPassword('hunter2-hunter2'),
    });

    const result = await controller.login({
      username: 'CLUB-PLAYER',
      password: 'hunter2-hunter2',
    });

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { username: 'club-player' },
    });
    expect(result.user.username).toBe('club-player');
    expect(result.token).toMatch(/^gml\./);
  });

  it('gives one error for an unknown user and for a wrong password', async () => {
    const { controller, prisma } = makeController();
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(
      controller.login({ username: 'nobody', password: 'hunter2-hunter2' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      username: 'club-player',
      email: null,
      passwordHash: hashPassword('right-password'),
    });

    await expect(
      controller.login({ username: 'club-player', password: 'wrong-password' }),
    ).rejects.toThrow('Wrong username or password.');
  });
});
