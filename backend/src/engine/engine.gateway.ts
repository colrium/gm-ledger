import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { EngineService } from './engine.service';

export interface AnalysisJobDto {
  gameId?: string;
  pgn?: string;
  depth?: number;
}

/**
 * Streams live analysis progress to connected clients.
 *
 * Events:
 *  - client → server: `analyze:request`  { gameId?, pgn?, depth? }
 *  - server → client: `analyze:progress` { done, total, current }
 *  - server → client: `analyze:complete` { result }
 *  - server → client: `analyze:error`    { message }
 */
@WebSocketGateway({ cors: { origin: '*', namespace: '/engine' } })
export class EngineGateway {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(EngineGateway.name);

  constructor(private readonly engineService: EngineService) {}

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
      client.emit('analyze:progress', { done: 0, total, current: null });

      const result = await this.engineService.analyseSanMoves(
        sanMoves,
        payload.depth ?? 16,
      );

      client.emit('analyze:progress', { done: total, total, current: null });
      client.emit('analyze:complete', { result });
    } catch (err) {
      this.logger.error(`Analysis failed: ${(err as Error).message}`);
      client.emit('analyze:error', { message: (err as Error).message });
    }
  }
}
