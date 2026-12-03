import {
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { PlatformName } from '../platforms/platforms.types';
import type { PublicBot } from './bots.service';
import { BotBuildEventsService } from './bot-build.events';
import {
  PlayerProfileService,
  type ProfileBuildStage,
} from './player-profile.service';

export type BotBuildStage = ProfileBuildStage | 'done' | 'failed';

/** One build as the client sees it (no engine internals, no user id). */
export interface PublicBotBuild {
  jobId: string;
  username: string;
  stage: BotBuildStage;
  message: string;
  /** Games imported for this build (0 when the archive already had them). */
  imported: number;
  platform: PlatformName | null;
  /** Analyses that finished out of the ones this build started. */
  analysed: { done: number; total: number } | null;
  bot: PublicBot | null;
  queued: number;
  error: string | null;
  done: boolean;
}

interface BotBuildJob extends PublicBotBuild {
  userId: string;
  key: string;
  /** When the job was created; `latest` orders by this, never by map order. */
  startedAt: number;
  finishedAt: number | null;
}

/** Finished jobs stay readable this long, so a reload still sees the result. */
const JOB_TTL_MS = 60 * 60_000;
/** Bound on remembered jobs, so a long-running process cannot grow forever. */
const MAX_JOBS = 200;

/**
 * Runs "play like a player" builds in the background.
 *
 * A build can import and analyse several games, which is far too slow for
 * one request. `start` returns a receipt immediately, the stages stream over
 * the `botbuild:<jobId>` socket room, and `find`/`latest` answer the same
 * state for a client that missed an event. A second start for the same
 * user and username joins the running job instead of importing twice.
 */
@Injectable()
export class BotBuildService {
  private readonly logger = new Logger(BotBuildService.name);
  private readonly jobs = new Map<string, BotBuildJob>();
  /** Running job per `userId:key`, so repeat submits coalesce. */
  private readonly active = new Map<string, string>();

  constructor(
    private readonly profiles: PlayerProfileService,
    private readonly events: BotBuildEventsService,
  ) {}

  /** Start (or join) a build. The return value is a receipt, not a result. */
  start(userId: string, rawUsername: string): PublicBotBuild {
    const username = rawUsername?.trim() ?? '';
    if (username.length < 1 || username.length > 40) {
      throw new BadRequestException('username must be 1 to 40 characters');
    }
    this.prune();

    const key = `${userId}:${username.toLowerCase()}`;
    const runningId = this.active.get(key);
    const running = runningId ? this.jobs.get(runningId) : undefined;
    if (running && running.finishedAt === null) return this.public(running);

    const job: BotBuildJob = {
      jobId: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
      userId,
      key: username.toLowerCase(),
      username,
      stage: 'searching',
      message: `Looking for ${username}`,
      imported: 0,
      platform: null,
      analysed: null,
      bot: null,
      queued: 0,
      error: null,
      done: false,
      startedAt: Date.now(),
      finishedAt: null,
    };
    this.jobs.set(job.jobId, job);
    this.active.set(key, job.jobId);
    // Deliberately not awaited: the HTTP response is the job receipt, and a
    // failure is recorded on the job (and emitted) by `run`.
    void this.run(job).catch((err) =>
      this.logger.warn(
        `Bot build ${job.jobId} failed unexpectedly: ${(err as Error).message}`,
      ),
    );
    return this.public(job);
  }

  /** One job, only for the user who started it. */
  find(userId: string, jobId: string): PublicBotBuild {
    const job = this.jobs.get(jobId);
    if (!job || job.userId !== userId) {
      throw new NotFoundException(`Unknown bot build "${jobId}"`);
    }
    return this.public(job);
  }

  /** The newest job for a username, so a reload can resume the display. */
  latest(userId: string, rawUsername: string): PublicBotBuild {
    const key = `${userId}:${(rawUsername ?? '').trim().toLowerCase()}`;
    let latest: BotBuildJob | null = null;
    for (const job of this.jobs.values()) {
      if (`${job.userId}:${job.key}` !== key) continue;
      if (!latest || job.startedAt >= latest.startedAt) latest = job;
    }
    if (!latest) {
      throw new NotFoundException(`No build for "${rawUsername}" yet`);
    }
    return this.public(latest);
  }

  /** Socket subscription guard: only the job's own user may follow it. */
  owns(userId: string, jobId: string): boolean {
    return this.jobs.get(jobId)?.userId === userId;
  }

  private async run(job: BotBuildJob): Promise<void> {
    try {
      const result = await this.profiles.build(job.userId, job.username, {
        stage: (stage, message) => {
          job.stage = stage;
          job.message = message;
          this.events.emitProgress(this.public(job));
        },
        analysisProgress: (done, total) => {
          job.analysed = { done, total };
          job.message = `Analysing ${done} of ${total} games`;
          this.events.emitProgress(this.public(job));
        },
        awaitAnalyses: true,
      });
      job.bot = result.bot;
      job.queued = result.queued;
      job.imported = result.imported;
      job.platform = result.platform;
      job.stage = 'done';
      job.done = true;
      job.finishedAt = Date.now();
      job.message = result.bot.shared
        ? `${result.bot.label} is ready and shared with every user.`
        : `${result.bot.label} is ready from ${result.gamesUsed} games.`;
      this.events.emitComplete(this.public(job));
    } catch (err) {
      job.stage = 'failed';
      job.done = true;
      job.finishedAt = Date.now();
      // A service exception carries the player-facing message; anything else
      // must not leak internals (a database error, a stack) into the panel.
      job.error =
        err instanceof HttpException
          ? this.exceptionMessage(err)
          : 'The build failed. Try again.';
      job.message = job.error;
      this.events.emitFailed(this.public(job));
    }
  }

  private exceptionMessage(err: HttpException): string {
    const response = err.getResponse();
    if (typeof response === 'string') return response;
    if (response && typeof response === 'object' && 'message' in response) {
      const message = (response as { message?: unknown }).message;
      if (Array.isArray(message)) return message.join(', ');
      if (typeof message === 'string') return message;
    }
    return err.message;
  }

  private public(job: BotBuildJob): PublicBotBuild {
    return {
      jobId: job.jobId,
      username: job.username,
      stage: job.stage,
      message: job.message,
      imported: job.imported,
      platform: job.platform,
      analysed: job.analysed,
      bot: job.bot,
      queued: job.queued,
      error: job.error,
      done: job.done,
    };
  }

  /** Drop old finished jobs (and their active marker) before a new start. */
  private prune(): void {
    const now = Date.now();
    for (const [id, job] of this.jobs) {
      if (job.finishedAt !== null && now - job.finishedAt > JOB_TTL_MS) {
        this.jobs.delete(id);
        if (this.active.get(`${job.userId}:${job.key}`) === id) {
          this.active.delete(`${job.userId}:${job.key}`);
        }
      }
    }
    if (this.jobs.size <= MAX_JOBS) return;
    const finished = [...this.jobs.values()]
      .filter((job) => job.finishedAt !== null)
      .sort((a, b) => (a.finishedAt ?? 0) - (b.finishedAt ?? 0));
    for (const job of finished) {
      if (this.jobs.size <= MAX_JOBS) break;
      this.jobs.delete(job.jobId);
    }
  }
}
