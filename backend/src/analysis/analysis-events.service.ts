import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';

/**
 * Socket.IO fan-out for analysis runs.
 *
 * AnalysisService needs to emit progress; EngineGateway needs to start runs
 * through AnalysisService. Injecting each into the other is a provider cycle,
 * so both depend on this small event sink instead. The gateway attaches the
 * server once at boot; the service never knows about gateways, sockets or
 * clients, and a missing server (unit tests, boot order) simply drops events.
 *
 * Events are advisory. Every payload can be recovered from
 * `GET /api/analysis/:gameId`; none of them is the source of truth.
 */
@Injectable()
export class AnalysisEventsService {
	private server?: Server;

	attach(server: Server): void {
		this.server = server;
	}

	/** A run has been persisted as PENDING but has not started yet. */
	emitQueued(gameId: string, depth: number): void {
		this.server
			?.to(`game:${gameId}`)
			.emit('analyze:queued', { gameId, depth });
	}

	/** The worker has picked the run up: 0 of `total` plies scored. */
	emitRunning(gameId: string, total: number): void {
		this.server?.to(`game:${gameId}`).emit('analyze:progress', {
			gameId,
			done: 0,
			total,
			phase: 'running',
		});
	}

	/** Broadcast per-ply progress for a run (socket- or HTTP-started). */
	emitProgress(gameId: string, done: number, total: number): void {
		this.server?.to(`game:${gameId}`).emit('analyze:progress', {
			gameId,
			done,
			total,
			phase: 'running',
		});
	}

	/** Broadcast completion for a run. */
	emitComplete(gameId: string, result: unknown): void {
		this.server?.to(`game:${gameId}`).emit('analyze:complete', {
			gameId,
			result,
		});
	}

	/** Terminal failure, so a panel stops waiting on a run that ended. */
	emitFailed(gameId: string, message: string): void {
		this.server
			?.to(`game:${gameId}`)
			.emit('analyze:failed', { gameId, message });
	}

	/** Terminal cancellation. */
	emitCancelled(gameId: string): void {
		this.server?.to(`game:${gameId}`).emit('analyze:cancelled', { gameId });
	}
}
