import { ForbiddenException } from '@nestjs/common';
import { EngineGateway } from './engine.gateway';
import type { AuthService } from '../auth/auth.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { AnalysisStarter } from '../analysis/analysis-starter';
import { AnalysisEventsService } from '../analysis/analysis-events.service';

type FakeClient = {
  handshake: { auth: Record<string, unknown>; headers: Record<string, string> };
  data: Record<string, unknown>;
  emit: jest.Mock;
  disconnect: jest.Mock;
  join: jest.Mock;
  leave: jest.Mock;
};

function client(token?: string): FakeClient {
  return {
    handshake: {
      auth: token ? { token } : {},
      headers: token ? { authorization: `Bearer ${token}` } : {},
    },
    data: {},
    emit: jest.fn(),
    disconnect: jest.fn(),
    join: jest.fn().mockResolvedValue(undefined),
    leave: jest.fn().mockResolvedValue(undefined),
  };
}

function setup() {
  const auth = {
    verify: jest.fn().mockReturnValue({ userId: 'user_1', version: 0 }),
  };
  const prisma = {
    user: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'user_1',
        tokenVersion: 0,
        disabled: false,
        deletedAt: null,
      }),
    },
    game: { findFirst: jest.fn().mockResolvedValue({ id: 'game_1' }) },
  };
  const analysis = {
    start: jest.fn().mockResolvedValue({ status: 'PENDING' }),
  };
  const gateway = new EngineGateway(
    auth as unknown as AuthService,
    prisma as unknown as PrismaService,
    analysis as unknown as AnalysisStarter,
    new AnalysisEventsService(),
  );
  return { gateway, auth, prisma, analysis };
}

type Middleware = (
  socket: FakeClient,
  next: (err?: Error) => void,
) => Promise<void>;

/** Register the handshake middleware on a fake server and return it. */
function handshake(gateway: EngineGateway): Middleware {
  const registered: { fn: Middleware | null } = { fn: null };
  gateway.afterInit({
    use: (fn: Middleware) => {
      registered.fn = fn;
    },
  } as never);
  const middleware = registered.fn;
  if (!middleware) throw new Error('handshake middleware was not registered');
  return middleware;
}

describe('EngineGateway authentication', () => {
  it('rejects a handshake without a token', async () => {
    const { gateway, auth } = setup();
    const next = jest.fn();

    await handshake(gateway)(client(), next);

    expect(auth.verify).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.any(Error));
  });

  it('rejects a handshake whose token does not verify', async () => {
    const { gateway, auth } = setup();
    auth.verify.mockReturnValue(null);
    const next = jest.fn();

    await handshake(gateway)(client('gml.forged.token.sig'), next);

    expect(next).toHaveBeenCalledWith(expect.any(Error));
  });

  it('rejects a signed token whose user no longer exists', async () => {
    const { gateway, prisma } = setup();
    prisma.user.findUnique.mockResolvedValue(null);
    const next = jest.fn();

    await handshake(gateway)(client('gml.ghost.9999999999.sig'), next);

    expect(next).toHaveBeenCalledWith(expect.any(Error));
  });

  it('binds a verified token to the user id before connect', async () => {
    const { gateway, auth, prisma } = setup();
    const socket = client('valid');
    const next = jest.fn();

    await handshake(gateway)(socket, next);

    expect(auth.verify).toHaveBeenCalledWith('valid');
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'user_1' },
      select: {
        id: true,
        tokenVersion: true,
        disabled: true,
        deletedAt: true,
      },
    });
    expect(socket.data.userId).toBe('user_1');
    expect(next).toHaveBeenCalledWith();
  });

  it('refuses a handshake for an archived account', async () => {
    const { gateway, prisma } = setup();
    prisma.user.findUnique.mockResolvedValue({
      id: 'user_1',
      tokenVersion: 0,
      disabled: false,
      deletedAt: new Date(),
    });
    const socket = client('valid');
    const next = jest.fn();

    await handshake(gateway)(socket, next);

    expect(next).toHaveBeenCalledWith(expect.any(Error));
    expect(socket.data.userId).toBeUndefined();
  });

  it('refuses a handshake for a disabled account', async () => {
    const { gateway, prisma } = setup();
    prisma.user.findUnique.mockResolvedValue({
      id: 'user_1',
      tokenVersion: 0,
      disabled: true,
    });
    const socket = client('valid');
    const next = jest.fn();

    await handshake(gateway)(socket, next);

    expect(next).toHaveBeenCalledWith(expect.any(Error));
    expect(socket.data.userId).toBeUndefined();
  });
});

describe('EngineGateway subscriptions', () => {
  it('joins the room for a game the user owns', async () => {
    const { gateway, prisma } = setup();
    const socket = client('valid');
    await handshake(gateway)(socket, jest.fn());

    const ack = await gateway.handleSubscribe(socket as never, { gameId: 'game_1' });

    expect(prisma.game.findFirst).toHaveBeenCalledWith({
      where: { id: 'game_1', account: { userId: 'user_1' } },
      select: { id: true },
    });
    expect(socket.join).toHaveBeenCalledWith('game:game_1');
    expect(ack).toEqual({ subscribed: 'game_1' });
  });

  it('refuses a game owned by someone else, without saying whether it exists', async () => {
    const { gateway, prisma } = setup();
    prisma.game.findFirst.mockResolvedValue(null);
    const socket = client('valid');
    await handshake(gateway)(socket, jest.fn());

    const ack = await gateway.handleSubscribe(socket as never, {
      gameId: 'someone-elses-game',
    });

    expect(socket.join).not.toHaveBeenCalled();
    expect(socket.emit).toHaveBeenCalledWith('analyze:error', {
      message: 'You can only follow your own games',
    });
    expect(ack).toEqual({ subscribed: null });
  });

  it('refuses an unauthenticated subscription', async () => {
    const { gateway } = setup();
    const socket = client();

    const ack = await gateway.handleSubscribe(socket as never, { gameId: 'game_1' });

    expect(socket.join).not.toHaveBeenCalled();
    expect(socket.disconnect).toHaveBeenCalledWith(true);
    expect(ack).toEqual({ subscribed: null });
  });

  it('leaves the room on unsubscribe', () => {
    const { gateway } = setup();
    const socket = client('valid');

    gateway.handleUnsubscribe(socket as never, { gameId: 'game_1' });

    expect(socket.leave).toHaveBeenCalledWith('game:game_1');
  });

  it('starts a run for the authenticated owner over the socket', async () => {
    const { gateway, analysis } = setup();
    const socket = client('valid');
    await handshake(gateway)(socket, jest.fn());

    const ack = await gateway.handleStart(socket as never, {
      gameId: 'game_1',
      depth: 18,
    });

    expect(analysis.start).toHaveBeenCalledWith('game_1', 18, 'user_1');
    expect(ack).toEqual({ ok: true, gameId: 'game_1', status: 'PENDING' });
  });

  it('clamps the socket depth and refuses an anonymous start', async () => {
    const { gateway, analysis } = setup();
    const anonymous = client();

    const refused = await gateway.handleStart(anonymous as never, {
      gameId: 'game_1',
    });
    expect(refused.ok).toBe(false);
    expect(analysis.start).not.toHaveBeenCalled();

    const socket = client('valid');
    await handshake(gateway)(socket, jest.fn());
    await gateway.handleStart(socket as never, { gameId: 'game_1', depth: 99 });
    expect(analysis.start).toHaveBeenCalledWith('game_1', 30, 'user_1');
  });

  it('returns the service refusal without starting twice', async () => {
    const { gateway, analysis } = setup();
    analysis.start.mockRejectedValue(
      new ForbiddenException('Cross-user access is not allowed'),
    );
    const socket = client('valid');
    await handshake(gateway)(socket, jest.fn());

    const ack = await gateway.handleStart(socket as never, { gameId: 'other' });

    expect(ack).toEqual({
      ok: false,
      gameId: 'other',
      error: 'Cross-user access is not allowed',
    });
  });

  it('rate-limits socket starts like the HTTP route', async () => {
    const { gateway, analysis } = setup();
    const socket = client('valid');
    await handshake(gateway)(socket, jest.fn());

    for (let i = 0; i < 10; i++) {
      await gateway.handleStart(socket as never, { gameId: `game_${i}` });
    }
    const limited = await gateway.handleStart(socket as never, {
      gameId: 'game_11',
    });

    expect(analysis.start).toHaveBeenCalledTimes(10);
    expect(limited.ok).toBe(false);
    expect(limited.error).toContain('Too many analysis requests');
  });
});
