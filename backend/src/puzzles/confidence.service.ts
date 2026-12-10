import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Confidence calibration (frontend Milestone 45, backend Milestone 44). The
 * player states how sure they are before the first move of a solve. The
 * server stores that number and later compares it with what actually
 * happened, so the curve is a fact rather than a feeling.
 */

export interface ConfidenceBucket {
  /** Lower bound of the bucket, 0, 20, 40, 60 or 80. */
  from: number;
  to: number;
  sessions: number;
  solved: number;
  /** Mean stated confidence in this bucket, percent. */
  stated: number | null;
  /** Share of solves, percent. */
  actual: number | null;
  /** stated - actual: positive means over-confident. */
  gap: number | null;
}

export interface CalibrationReport {
  /** Sessions with a confidence value that reached a terminal state. */
  sessions: number;
  solved: number;
  /** Mean absolute gap between stated confidence and outcome, percent. */
  meanGap: number | null;
  /** Brier score: 0 is perfect, 0.25 is a coin flip. */
  brier: number | null;
  buckets: ConfidenceBucket[];
  /** One sentence the client can print, from the numbers above. */
  summary: string | null;
}

const BUCKET = 20;

@Injectable()
export class ConfidenceService {
  constructor(private readonly prisma: PrismaService) {}

  /** Record the stated confidence once, before the first move. */
  async set(
    userId: string,
    puzzleId: string,
    input: { sessionId: string; confidence: number },
  ): Promise<{ confidence: number; sessionId: string }> {
    const value = Math.round(input.confidence);
    if (!Number.isFinite(value) || value < 0 || value > 100) {
      throw new BadRequestException('confidence must be between 0 and 100');
    }
    const session = await this.prisma.puzzleSolveSession.findFirst({
      where: { id: input.sessionId, userId, puzzleId },
      select: { id: true, status: true, step: true, wrongMoves: true },
    });
    if (!session) throw new NotFoundException('Unknown solve session');
    if (session.status !== 'ACTIVE') {
      throw new BadRequestException('That solve is already finished');
    }
    if (session.step > 1 || session.wrongMoves > 0) {
      throw new BadRequestException(
        'State your confidence before your first move',
      );
    }
    await this.prisma.puzzleSolveSession.update({
      where: { id: session.id },
      data: { confidence: value },
    });
    return { confidence: value, sessionId: session.id };
  }

  /** Stated confidence against the measured solve rate. */
  async report(userId: string): Promise<CalibrationReport> {
    const rows = await this.prisma.puzzleSolveSession.findMany({
      where: { userId, confidence: { not: null }, status: { not: 'ACTIVE' } },
      select: { confidence: true, status: true },
    });
    const buckets: ConfidenceBucket[] = Array.from(
      { length: 100 / BUCKET },
      (_, index) => ({
        from: index * BUCKET,
        to: (index + 1) * BUCKET,
        sessions: 0,
        solved: 0,
        stated: null,
        actual: null,
        gap: null,
      }),
    );
    let statedSum = 0;
    let solved = 0;
    	let brierSum = 0;

    for (const row of rows) {
      const confidence = row.confidence as number;
      const index = Math.min(
        Math.floor(confidence / BUCKET),
        buckets.length - 1,
      );
      const bucket = buckets[index];
      bucket.sessions++;
      const isSolved = row.status === 'SOLVED';
      if (isSolved) {
        bucket.solved++;
        solved++;
      }
      bucket.stated = (bucket.stated ?? 0) + confidence;
      statedSum += confidence;
      const outcome = isSolved ? 1 : 0;
      brierSum += (confidence / 100 - outcome) ** 2;
    }

    for (const bucket of buckets) {
      if (bucket.sessions === 0) continue;
      const stated = (bucket.stated as number) / bucket.sessions;
      const actual = (bucket.solved / bucket.sessions) * 100;
      bucket.stated = Math.round(stated * 10) / 10;
      bucket.actual = Math.round(actual * 10) / 10;
      		bucket.gap = Math.round((stated - actual) * 10) / 10;
    }

    const meanStated = rows.length ? statedSum / rows.length : null;
    const meanActual = rows.length ? (solved / rows.length) * 100 : null;
    const meanGap =
      meanStated !== null && meanActual !== null
        ? Math.round(Math.abs(meanStated - meanActual) * 10) / 10
        : null;
    const brier = rows.length
      ? Math.round((brierSum / rows.length) * 1000) / 1000
      : null;

    return {
      sessions: rows.length,
      solved,
      meanGap,
      brier,
      buckets,
      summary: this.summary(rows.length, meanGap, meanStated, meanActual),
    };
  }

  private summary(
    sessions: number,
    meanGap: number | null,
    meanStated: number | null,
    meanActual: number | null,
  ): string | null {
    if (sessions === 0) return null;
    if (meanGap === null || meanStated === null || meanActual === null) {
      return null;
    }
    if (meanGap <= 10) {
      return `Well calibrated: you average ${Math.round(meanStated)}% confidence and solve ${Math.round(meanActual)}%.`;
    }
    const direction = meanStated > meanActual ? 'over-confident' : 'under-confident';
    return `You are ${direction} by ${Math.round(meanGap)} points on average.`;
  }
}
