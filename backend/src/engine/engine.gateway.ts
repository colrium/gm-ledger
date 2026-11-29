import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { AuthService } from '../auth/auth.service';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Streams analysis progress to connected clients.
 *
 * The socket is authenticated by the same bearer token as the REST API: the
 * client passes it in the handshake (`io(url, { auth: { token } })`) and a
 * connection without a valid token is closed immediately. `analyze:subscribe`
 * joins a game's room only when the token owner owns that game, so a client
 * can neither watch another player's run nor receive its result.
 *
 * There is deliberately no client-triggered analysis event. Starting a run goes
 * through `POST /api/analysis/:gameId/run` (or `/batch`) and its queue, so the
 * socket cannot be used to run the engine directly, bypass engine concurrency
 * or escape the HTTP rate limits.
 *
 * Events:
 *  - client → server: `analyze:subscribe`   { gameId }
 *  - client → server: `analyze:unsubscribe` { gameId }
 *  - server → client: `analyze:progress`    { gameId, done, total, current }
 *  - server → client: `analyze:complete`    { gameId, result }
 *  - server → client: `analyze:error`       { message }
 *
 * REST-triggered runs also broadcast `analyze:progress` to the `game:{gameId}`
 * room — subscribe first, then POST.
 */
@WebSocketGateway({
  // The real allow-list is applied by `CorsIoAdapter` in main.ts.
  cors: { origin: true },
})
export class EngineGateway implements OnGatewayInit {
  @WebSocketServer() server!: Server;

  private readonly logger = new Logger(EngineGateway.name);

  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Authentication is handshake middleware, not `handleConnection`: the user id
   * is bound before the client's `connect` fires, so an `analyze:subscribe`
   * emitted right after connecting can never race the auth lookup. Rejected
   * clients get `connect_error` and no socket at all.
   */
  afterInit(server: Server) {
    server.use(async (socket, next) => {
      const userId = await this.authenticate(socket);
      if (!userId) {
        next(new Error('Sign in to follow analysis progress'));
        return;
      }
      socket.data.userId = userId;
      next();
    });
  }

  private async authenticate(socket: Socket): Promise<string | null> {
    const token = this.bearerToken(socket);
    const verified = token ? this.auth.verify(token) : null;
    if (!verified) return null;
    const user = await this.prisma.user
      .findUnique({ where: { id: verified.userId }, select: { id: true } })
      .catch((err: Error) => {
        this.logger.warn(`Socket auth lookup failed: ${err.message}`);
        return null;
      });
    return user?.id ?? null;
  }

  @SubscribeMessage('analyze:subscribe')
  async handleSubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { gameId?: string },
  ) {
    const gameId = payload?.gameId;
    if (!gameId) return { subscribed: null };

    const userId = client.data.userId as string | undefined;
    if (!userId) {
      this.refuse(client, 'Sign in to follow analysis progress');
      return { subscribed: null };
    }

    const owned = await this.prisma.game
      .findFirst({
        where: { id: gameId, account: { userId } },
        select: { id: true },
      })
      .catch((err: Error) => {
        this.logger.warn(`Socket ownership check failed: ${err.message}`);
        return null;
      });
    if (!owned) {
      // Do not reveal whether the game exists: both answers are "no".
      client.emit('analyze:error', {
        message: 'You can only follow your own games',
      });
      return { subscribed: null };
    }

    await client.join(`game:${gameId}`);
    return { subscribed: gameId };
  }

  @SubscribeMessage('analyze:unsubscribe')
  handleUnsubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { gameId?: string },
  ) {
    if (payload?.gameId) {
      void client.leave(`game:${payload.gameId}`);
    }
    return { subscribed: null };
  }

  /** Broadcast per-ply progress for a REST-triggered run. */
  emitProgress(gameId: string, done: number, total: number) {
    this.server
      ?.to(`game:${gameId}`)
      .emit('analyze:progress', { gameId, done, total, current: null });
  }

  /** Broadcast completion for a REST-triggered run. */
  emitComplete(gameId: string, result: unknown) {
    this.server?.to(`game:${gameId}`).emit('analyze:complete', { gameId, result });
  }

  private bearerToken(client: Socket): string | null {
    const fromAuth = client.handshake.auth?.token;
    if (typeof fromAuth === 'string' && fromAuth) return fromAuth;
    const header = client.handshake.headers.authorization;
    return typeof header === 'string' && header.startsWith('Bearer ')
      ? header.slice('Bearer '.length).trim()
      : null;
  }

  /** Defense in depth: a socket without a bound user is closed. */
  private refuse(client: Socket, message: string) {
    client.emit('analyze:error', { message });
    client.disconnect(true);
  }
}
