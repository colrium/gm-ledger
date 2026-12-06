import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { AdminGuard, AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';

type Row = {
  id: string;
  username: string;
  email: string | null;
  role: 'USER' | 'ADMIN';
  disabled: boolean;
  disabledReason: string | null;
  deletedAt: Date | null;
  totpEnabledAt: Date | null;
  tokenVersion: number;
};

function makeGuard(row: Partial<Row> = {}) {
  const prisma = {
    user: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'user-1',
        username: 'club-player',
        email: null,
        role: 'USER',
        disabled: false,
        disabledReason: null,
        deletedAt: null,
        totpEnabledAt: null,
        tokenVersion: 2,
        ...row,
      }),
    },
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const auth = new AuthService({ authSecret: 'test-secret', authTokenTtlHours: 1 } as any);
  const reflector = { getAllAndOverride: () => false };
  const guard = new AuthGuard(
    reflector as never,
    auth,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    prisma as any,
  );
  return { guard, prisma, auth };
}

function httpContext(token: string): ExecutionContext {
  // One request object: the guard attaches `user` to it for the handler.
  const req: { headers: Record<string, string>; user?: unknown } = {
    headers: { authorization: `Bearer ${token}` },
  };
  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => undefined,
    getClass: () => undefined,
  } as unknown as ExecutionContext;
}

function adminContext(user?: {
  role: 'USER' | 'ADMIN';
  totpEnabledAt?: Date | null;
}): ExecutionContext {
  const req: { headers: Record<string, string>; user?: unknown } = {
    headers: {},
    ...(user ? { user } : {}),
  };
  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => undefined,
    getClass: () => undefined,
  } as unknown as ExecutionContext;
}

describe('AuthGuard token version', () => {
  it('accepts a token signed with the current version and attaches the user', async () => {
    const { guard, auth } = makeGuard();
    const context = httpContext(auth.issue('user-1', 2).token);

    await expect(guard.canActivate(context)).resolves.toBe(true);
    const req = context.switchToHttp().getRequest<{ user?: unknown }>();
    expect(req.user).toEqual({
      id: 'user-1',
      username: 'club-player',
      email: null,
      role: 'USER',
      totpEnabledAt: null,
    });
  });

  it('ends every older session after the version is bumped', async () => {
    const { guard, auth } = makeGuard();
    const beforeChange = auth.issue('user-1', 1).token;

    await expect(guard.canActivate(httpContext(beforeChange))).rejects.toThrow(
      'This session has ended: sign in again.',
    );
    await expect(
      guard.canActivate(httpContext(beforeChange)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('refuses a disabled account with 403 even with a valid token', async () => {
    const { guard, auth } = makeGuard({ disabled: true });

    await expect(
      guard.canActivate(httpContext(auth.issue('user-1', 2).token)),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      guard.canActivate(httpContext(auth.issue('user-1', 2).token)),
    ).rejects.toThrow('This account has been disabled.');
  });

  it('refuses an archived account with 403 even with a valid token', async () => {
    const { guard, auth } = makeGuard({ deletedAt: new Date() });

    await expect(
      guard.canActivate(httpContext(auth.issue('user-1', 2).token)),
    ).rejects.toThrow('This account has been deleted.');
  });

  it("names the admin's reason on a disabled request", async () => {
    const { guard, auth } = makeGuard({
      disabled: true,
      disabledReason: 'Chargeback',
    });

    await expect(
      guard.canActivate(httpContext(auth.issue('user-1', 2).token)),
    ).rejects.toThrow('This account has been disabled: Chargeback.');
  });

  it('rejects a missing bearer token before touching the database', async () => {
    const { guard, prisma } = makeGuard();
    const context = {
      switchToHttp: () => ({ getRequest: () => ({ headers: {} }) }),
      getHandler: () => undefined,
      getClass: () => undefined,
    } as unknown as ExecutionContext;

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });
});

describe('AdminGuard role check', () => {
  const guard = new AdminGuard();

  it('lets an admin through', () => {
    expect(guard.canActivate(adminContext({ role: 'ADMIN' }))).toBe(true);
  });

  it('refuses a plain user with 403', () => {
    expect(() => guard.canActivate(adminContext({ role: 'USER' }))).toThrow(
      ForbiddenException,
    );
    expect(() => guard.canActivate(adminContext({ role: 'USER' }))).toThrow(
      'Admins only.',
    );
  });

  it('refuses a request the auth guard did not mark with 401', () => {
    expect(() => guard.canActivate(adminContext())).toThrow(
      UnauthorizedException,
    );
  });

  describe('when ADMIN_MFA_REQUIRED is on', () => {
    afterEach(() => {
      delete process.env.ADMIN_MFA_REQUIRED;
    });

    it('refuses an admin who has not enrolled a second factor', () => {
      process.env.ADMIN_MFA_REQUIRED = 'true';
      expect(() =>
        guard.canActivate(adminContext({ role: 'ADMIN' })),
      ).toThrow('Set up two-factor authentication first.');
      expect(() =>
        guard.canActivate(adminContext({ role: 'ADMIN' })),
      ).toThrow(ForbiddenException);
    });

    it('lets an enrolled admin through', () => {
      process.env.ADMIN_MFA_REQUIRED = 'true';
      expect(
        guard.canActivate(
          adminContext({ role: 'ADMIN', totpEnabledAt: new Date() }),
        ),
      ).toBe(true);
    });
  });
});
