import { UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';

function makeGuard() {
  const prisma = {
    user: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'user-1',
        username: 'club-player',
        email: null,
        tokenVersion: 2,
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
