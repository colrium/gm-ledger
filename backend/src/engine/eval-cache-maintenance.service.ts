import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { appConfig } from '../config/app.config';
import { EngineService } from './engine.service';

/**
 * Keeps the eval cache bounded. Every analysis stores roughly two rows per
 * ply, so without eviction the table grows forever; a nightly prune is enough
 * because cached scores are cheap to recompute.
 */
@Injectable()
export class EvalCacheMaintenanceService {
  private readonly logger = new Logger(EvalCacheMaintenanceService.name);
  private readonly ttlDays: number;

  constructor(
    private readonly engine: EngineService,
    @Inject(appConfig.KEY) config: ConfigType<typeof appConfig>,
  ) {
    this.ttlDays = config.evalCacheTtlDays;
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async prune(): Promise<void> {
    try {
      const removed = await this.engine.pruneEvalCache(this.ttlDays);
      if (removed > 0) {
        this.logger.log(
          `Pruned ${removed} cached evaluation(s) older than ${this.ttlDays} days`,
        );
      }
    } catch (err) {
      // A maintenance failure must never take the API down.
      this.logger.warn(`Eval cache prune failed: ${(err as Error).message}`);
    }
  }
}
