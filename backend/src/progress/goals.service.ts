import { Injectable, NotFoundException } from '@nestjs/common';
import { GoalStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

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

  list(userId: string, status?: GoalStatus) {
    return this.prisma.coachingGoal.findMany({
      where: { userId, ...(status ? { status } : {}) },
      orderBy: { createdAt: 'desc' },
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

  private async get(userId: string, id: string) {
    const goal = await this.prisma.coachingGoal.findFirst({
      where: { id, userId },
    });
    if (!goal) throw new NotFoundException(`Goal ${id} not found`);
    return goal;
  }
}
