import { HttpException, Inject, Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { AuthService } from '../auth/auth.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  ANALYSIS_STARTER,
  type AnalysisStarter,
} from '../analysis/analysis-starter';
import { AnalysisEventsService } from '../analysis/analysis-events.service';

/**
 * Streams analysis progress to connected clients.
 *
 * The socket is authenticated by the same bearer token as the REST API: the
 * client passes it in the handshake (`io(url, { auth: { token } })`) and a
 * connection without a valid token is closed immediately. `analyze:subscribe`
 * joins a game's room only when the token owner owns that game, so a client
 * can neither watch another player's run nor receive its result.
 *
 * A run can be requested over the socket (`analyze:start`) so a review panel
 * does not depend on a separate HTTP round trip. It enters the same queue and
 * ownership checks as `POST /api/analysis/:gameId/run`; the socket path adds a
 * per-user start limit matching the HTTP route. The HTTP route remains the
 * fallback (and the only path for `/batch`), so a disconnected or older socket
 * never prevents analysis.
 *
 * Events:
 *  - client → server: `analyze:start`       { gameId, depth? } → ack
 *  - client → server: `analyze:subscribe`   { gameId }
 *  - client → server: `analyze:unsubscribe` { gameId }
 *  - server → client: `analyze:queued`      { gameId, depth }
 *  - server → client: `analyze:progress`    { gameId, done, total, phase }
 *  - server → client: `analyze:complete`    { gameId, result }
 *  - server → client: `analyze:failed`      { gameId, message }
 *  - server → client: `analyze:cancelled`   { gameId }
 *  - server → client: `analyze:error`       { message }
 *
 * Runs started over HTTP also broadcast to the `game:{gameId}` room, so the
 * client can subscribe before either start path.
 */
@WebSocketGateway({
  // The real allow-list is applied by `CorsIoAdapter` in main.ts.
  cors: { origin: true },
})
export class EngineGateway implements OnGatewayInit {
  private readonly logger = new Logger(EngineGateway.name);

  /** Socket starts per user in the current minute (mirrors the HTTP limit). */
  private readonly startTimes = new Map<string, number[]>();

  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
    @Inject(ANALYSIS_STARTER)
    private readonly analysis: AnalysisStarter,
    private readonly events: AnalysisEventsService,
  ) {}

  /**
   * Authentication is handshake middleware, not `handleConnection`: the user id
   * is bound before the client's `connect` fires, so an `analyze:subscribe`
   * emitted right after connecting can never race the auth lookup. Rejected
   * clients get `connect_error` and no socket at all.
   */
  afterInit(server: Server) {
    // The event sink lives in AnalysisModule and serves both HTTP-started and
    // socket-started runs; this is the one place the server is attached.
    this.events.attach(server);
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

  /**
   * Start (or join) a run without an HTTP request. The ack is only a receipt:
   * the persisted row is authoritative, and a missing/lost ack is safe because
   * the client falls back to POST and the queue coalesces per game.
   */
  @SubscribeMessage('analyze:start')
  async handleStart(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { gameId?: string; depth?: number },
  ): Promise<{
    ok: boolean;
    gameId?: string;
    status?: string;
    error?: string;
  }> {
    const userId = client.data.userId as string | undefined;
    if (!userId) {
      return { ok: false, error: 'Sign in to run analysis.' };
    }

    const gameId =
      typeof payload?.gameId === 'string' ? payload.gameId.trim() : '';
    if (!gameId) return { ok: false, error: 'Choose a game to analyse.' };

    const requestedDepth = Number(payload?.depth ?? 16);
    const depth = Number.isInteger(requestedDepth)
      ? Math.min(30, Math.max(1, requestedDepth))
      : 16;

    if (!this.allowStart(userId)) {
      return {
        ok: false,
        gameId,
        error: 'Too many analysis requests — wait a minute and try again.',
      };
    }

    try {
      // AnalysisService repeats the ownership check with the authenticated
      // user id; the socket never supplies an identity.
      const analysis = await this.analysis.start(gameId, depth, userId);
      return { ok: true, gameId, status: analysis.status };
    } catch (err) {
      return { ok: false, gameId, error: this.errorMessage(err) };
    }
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

  private bearerToken(client: Socket): string | null {
    const fromAuth = client.handshake.auth?.token;
    if (typeof fromAuth === 'string' && fromAuth) return fromAuth;
    const header = client.handshake.headers.authorization;
    return typeof header === 'string' && header.startsWith('Bearer ')
      ? header.slice('Bearer '.length).trim()
      : null;
  }

  /**
   * Sliding one-minute window. Analysis is CPU-bound, so a socket starts that
   * could bypass the HTTP limit would be a queue-stuffing hole rather than a
   * convenience.
   */
  private allowStart(userId: string): boolean {
    const now = Date.now();
    const recent = (this.startTimes.get(userId) ?? []).filter(
      (at) => now - at < 60_000,
    );
    if (recent.length >= 10) {
      this.startTimes.set(userId, recent);
      return false;
    }
    recent.push(now);
    this.startTimes.set(userId, recent);
    return true;
  }

  /** A client-safe message from a service exception. */
  private errorMessage(err: unknown): string {
    if (err instanceof HttpException) {
      const response = err.getResponse();
      if (typeof response === 'string') return response;
      if (response && typeof response === 'object' && 'message' in response) {
        const message = (response as { message?: unknown }).message;
        if (Array.isArray(message)) return message.join(', ');
        if (typeof message === 'string') return message;
      }
      return err.message;
    }
    return 'Could not start analysis.';
  }

  /** Defense in depth: a socket without a bound user is closed. */
  private refuse(client: Socket, message: string) {
    client.emit('analyze:error', { message });
    client.disconnect(true);
  }
}
