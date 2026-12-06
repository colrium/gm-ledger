import { Injectable, NotFoundException } from '@nestjs/common';
import { GoalStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { buildGoalOutcome } from './goal-outcome';
import { toUsernameSet } from './user-color';

export interface CreateGoalInput {
  title: string;
  description?: string;
  target?: string;
}

export interface UpdateGoalInput {
  title?: string;
  description?: string;
  target?: string;
  status?: GoalStatus;
}

@Injectable()
export class GoalsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Newest goals first. Bounded like every other collection: 20 by default,
   * 100 when a caller asks for a larger page. There is no cursor because a
   * goal list is short-lived and the product never needs an archive walk.
   */
  list(userId: string, status?: GoalStatus, take = 20) {
    return this.prisma.coachingGoal.findMany({
      where: { userId, ...(status ? { status } : {}) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: Math.min(Math.max(Math.trunc(take), 1), 100),
    });
  }

  create(userId: string, input: CreateGoalInput) {
    return this.prisma.coachingGoal.create({
      data: { userId, title: input.title, description: input.description, target: input.target },
    });
  }

  async update(userId: string, id: string, input: UpdateGoalInput) {
    await this.get(userId, id);
    return this.prisma.coachingGoal.update({ where: { id }, data: input });
  }

  async remove(userId: string, id: string) {
    await this.get(userId, id);
    await this.prisma.coachingGoal.delete({ where: { id } });
    return { deleted: true };
  }

  /**
   * Compare the goal's weakness in games before and after it was adopted.
   * Games are split by `playedAt`, not import time, so a later import of an
   * old game is not counted as improvement.
   */
  async outcome(userId: string, id: string) {
    const goal = await this.get(userId, id);
    const [accounts, before, after] = await Promise.all([
      this.prisma.platformAccount.findMany({
        where: { userId, purpose: 'SYNCED' },
        select: { username: true },
      }),
      this.outcomeGames(userId, { lt: goal.createdAt }),
      this.outcomeGames(userId, { gte: goal.createdAt }),
    ]);
    return buildGoalOutcome(
      { id: goal.id, target: goal.target },
      before,
      after,
      toUsernameSet(accounts),
    );
  }

  /** Completed analyses in one side of the goal's adoption date. */
  private outcomeGames(
    userId: string,
    playedAt: { lt: Date } | { gte: Date },
  ) {
    return this.prisma.game.findMany({
      where: {
        account: { userId, purpose: 'SYNCED' },
        playedAt,
        analysis: { is: { status: 'COMPLETED' } },
      },
      select: {
        id: true,
        playedAt: true,
        result: true,
        endReason: true,
        openingName: true,
        whiteUsername: true,
        blackUsername: true,
        analysis: {
          select: {
            accuracyWhite: true,
            accuracyBlack: true,
            moves: {
              select: {
                ply: true,
                centipawnLoss: true,
                classification: true,
                fenBefore: true,
                san: true,
                clockMs: true,
              },
            },
          },
        },
      },
    });
  }

  private async get(userId: string, id: string) {
    const goal = await this.prisma.coachingGoal.findFirst({
      where: { id, userId },
    });
    if (!goal) throw new NotFoundException(`Goal ${id} not found`);
    return goal;
  }
}
