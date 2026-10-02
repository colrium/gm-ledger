import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { Server, Socket } from 'socket.io';
import { EngineService } from './engine.service';

export class AnalysisJobDto {
  @IsOptional()
  @IsString()
  gameId?: string;

  @IsOptional()
  @IsString()
  pgn?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(30)
  depth?: number;
}

/**
 * Streams live analysis progress to connected clients.
 *
 * Events:
 *  - client → server: `analyze:request`   { gameId?, pgn?, depth? }
 *  - client → server: `analyze:subscribe` { gameId } (join per-game room)
 *  - server → client: `analyze:progress`  { gameId?, done, total, current }
 *  - server → client: `analyze:complete`  { result }
 *  - server → client: `analyze:error`     { message }
 *
 * REST-triggered runs (`POST /api/analysis/:gameId/run`) also broadcast
 * `analyze:progress` to the `game:{gameId}` room — subscribe first, then POST.
 */
@WebSocketGateway({ cors: { origin: '*', namespace: '/engine' } })
export class EngineGateway {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(EngineGateway.name);

  constructor(private readonly engineService: EngineService) {}

  @SubscribeMessage('analyze:subscribe')
  handleSubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { gameId?: string },
  ) {
    if (payload?.gameId) {
      void client.join(`game:${payload.gameId}`);
    }
    return { subscribed: payload?.gameId ?? null };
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

  @SubscribeMessage('analyze:request')
  async handleAnalyzeRequest(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: AnalysisJobDto,
  ) {
    try {
      const pgn = payload.pgn;
      if (!pgn) {
        client.emit('analyze:error', { message: 'pgn is required' });
        return;
      }

      const sanMoves = this.engineService.sanFromPgn(pgn);
      const total = sanMoves.length;

      // First pass: initial evaluation (server-side only sanity check).
      client.emit('analyze:progress', {
        gameId: payload.gameId ?? null,
        done: 0,
        total,
        current: null,
      });

      const result = await this.engineService.analyseSanMoves(
        sanMoves,
        payload.depth ?? 16,
        {
          onProgress: (done) =>
            client.emit('analyze:progress', {
              gameId: payload.gameId ?? null,
              done,
              total,
              current: null,
            }),
        },
      );

      client.emit('analyze:complete', { result });
    } catch (err) {
      this.logger.error(`Analysis failed: ${(err as Error).message}`);
      client.emit('analyze:error', { message: (err as Error).message });
    }
  }
}
