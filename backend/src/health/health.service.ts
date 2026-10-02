import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StockfishService } from '../engine/stockfish.service';

export interface HealthReport {
  status: 'ok' | 'degraded';
  database: 'up' | 'down';
  engine: 'up' | 'down';
  engineDetail?: string;
}

/** Liveness probe: DB connectivity + engine pool availability. */
@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stockfish: StockfishService,
  ) {}

  async check(): Promise<HealthReport> {
    let database: 'up' | 'down' = 'down';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      database = 'up';
    } catch {
      database = 'down';
    }

    const engineStatus = this.stockfish.getStatus();
    const engine: 'up' | 'down' =
      engineStatus.workers > 0 ? 'up' : 'down';

    return {
      status: database === 'up' ? 'ok' : 'degraded',
      database,
      engine,
      engineDetail:
        engineStatus.workers > 0
          ? `${engineStatus.workers} worker(s), ${engineStatus.queued} queued`
          : 'no engine workers — install stockfish or set STOCKFISH_PATH',
    };
  }
}
