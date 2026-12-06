import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';

/**
 * Socket.IO fan-out for bot builds.
 *
 * The build service needs to emit progress and the gateway needs to start
 * builds; both depend on this sink instead, so neither imports the other.
 * Events are advisory: `GET /api/bots/builds/:id` (or the per-username
 * route) always returns the same state a client may have missed.
 */
@Injectable()
export class BotBuildEventsService {
  private server?: Server;

  attach(server: Server): void {
    this.server = server;
  }

  /** A stage changed (searching, importing, analysing, done). */
  emitProgress(job: { jobId: string }): void {
    this.server?.to(`botbuild:${job.jobId}`).emit('bot:progress', job);
  }

  /** The build finished and its bot is stored. */
  emitComplete(job: { jobId: string }): void {
    this.server?.to(`botbuild:${job.jobId}`).emit('bot:complete', job);
  }

  /** The build failed; the job carries the message to show. */
  emitFailed(job: { jobId: string }): void {
    this.server?.to(`botbuild:${job.jobId}`).emit('bot:failed', job);
  }
}
