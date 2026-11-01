import { Inject, Injectable } from '@nestjs/common';
import type { Goal, GoalRepository, GoalSeed } from '@patrimo/api-domain';
import { GOAL_REPOSITORY } from '@patrimo/api-domain';
import { CreateGoalDto, GoalDto, UpdateGoalDto } from '@patrimo/contracts';

function toDto(goal: Goal): GoalDto {
  return {
    id: goal.id,
    name: goal.name,
    targetAmount: goal.targetAmount,
    targetDate: goal.targetDate ? goal.targetDate.toISOString().slice(0, 10) : null,
    envelopeIds: goal.envelopeIds,
    monthlyContribution: goal.monthlyContribution,
  };
}

function toPatch(input: UpdateGoalDto): Partial<GoalSeed> {
  const patch: Partial<GoalSeed> = {};
  if (input.name                !== undefined) patch.name                = input.name;
  if (input.targetAmount        !== undefined) patch.targetAmount        = input.targetAmount;
  if (input.targetDate          !== undefined) patch.targetDate          = input.targetDate ? new Date(input.targetDate) : null;
  if (input.envelopeIds         !== undefined) patch.envelopeIds         = input.envelopeIds;
  if (input.monthlyContribution !== undefined) patch.monthlyContribution = input.monthlyContribution;
  return patch;
}

@Injectable()
export class GoalService {
  constructor(@Inject(GOAL_REPOSITORY) private readonly goals: GoalRepository) {}

  async listForUser(userId: string): Promise<GoalDto[]> {
    const rows = await this.goals.findByUserId(userId);
    return rows.map(toDto);
  }

  async create(userId: string, input: CreateGoalDto): Promise<GoalDto> {
    const created = await this.goals.create({
      userId,
      name: input.name,
      targetAmount: input.targetAmount,
      targetDate: input.targetDate ? new Date(input.targetDate) : null,
      envelopeIds: input.envelopeIds ?? [],
      monthlyContribution: input.monthlyContribution ?? 0,
    });
    return toDto(created);
  }

  async update(id: string, userId: string, input: UpdateGoalDto): Promise<GoalDto | null> {
    const updated = await this.goals.updateForUser(id, userId, toPatch(input));
    return updated ? toDto(updated) : null;
  }

  async delete(id: string, userId: string): Promise<boolean> {
    return this.goals.deleteForUser(id, userId);
  }
}
