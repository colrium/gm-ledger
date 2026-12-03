import { Logger } from '@nestjs/common';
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
import { socketUserId } from '../common/socket-auth';
import { BotBuildService } from './bot-build.service';
import { BotBuildEventsService } from './bot-build.events';

/**
 * Streams "play like a player" build progress.
 *
 * The handshake carries the same bearer token as the REST API; a connection
 * without a valid one is closed. `bot:subscribe` joins `botbuild:<jobId>`
 * only for the user who started that build, so a client can neither watch nor
 * learn about another user's build.
 *
 * Events:
 *  - client → server: `bot:subscribe` { jobId } → ack
 *  - server → client: `bot:progress` { jobId, stage, message, ... }
 *  - server → client: `bot:complete` / `bot:failed`
 *  - server → client: `bot:error` { message }
 */
@WebSocketGateway({
  // The real allow-list is applied by `CorsIoAdapter` in main.ts.
  cors: { origin: true },
})
export class BotBuildGateway implements OnGatewayInit {
  private readonly logger = new Logger(BotBuildGateway.name);

  constructor(
    private readonly builds: BotBuildService,
    private readonly events: BotBuildEventsService,
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  afterInit(server: Server) {
    this.events.attach(server);
    server.use(async (socket, next) => {
      const userId = await socketUserId(
        socket,
        this.auth,
        this.prisma,
        this.logger,
      );
      if (!userId) {
        next(new Error('Sign in to follow a bot build'));
        return;
      }
      socket.data.userId = userId;
      next();
    });
  }

  @SubscribeMessage('bot:subscribe')
  async handleSubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { jobId?: string },
  ) {
    const userId = client.data.userId as string | undefined;
    const jobId =
      typeof payload?.jobId === 'string' ? payload.jobId.trim() : '';
    if (!userId || !jobId) return { subscribed: null };

    if (!this.builds.owns(userId, jobId)) {
      // Do not reveal whether the job exists: both answers are "no".
      client.emit('bot:error', {
        message: 'You can only follow your own bot builds',
      });
      return { subscribed: null };
    }

    await client.join(`botbuild:${jobId}`);
    return { subscribed: jobId };
  }
}
