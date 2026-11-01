import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Goal, GoalRepository, GoalSeed } from '@patrimo/api-domain';
import { Repository } from 'typeorm';
import { GoalOrmEntity } from '../orm-entities/goal.orm-entity';

// pg returns `date` columns as `YYYY-MM-DD` strings; coerce to Date so the
// domain entity stays honest about its type signature.
function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function toDomain(row: GoalOrmEntity): Goal {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    targetAmount: row.targetAmount,
    targetDate: row.targetDate ? toDate(row.targetDate) : null,
    envelopeIds: row.envelopeIds ?? [],
    monthlyContribution: row.monthlyContribution,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

@Injectable()
export class TypeOrmGoalRepository implements GoalRepository {
  constructor(
    @InjectRepository(GoalOrmEntity)
    private readonly repo: Repository<GoalOrmEntity>,
  ) {}

  async findByUserId(userId: string): Promise<Goal[]> {
    const rows = await this.repo.find({ where: { userId }, order: { createdAt: 'ASC' } });
    return rows.map(toDomain);
  }

  async create(seed: GoalSeed): Promise<Goal> {
    const saved = await this.repo.save(this.repo.create(seed as Partial<GoalOrmEntity>));
    return toDomain(saved);
  }

  async updateForUser(id: string, userId: string, patch: Partial<GoalSeed>): Promise<Goal | null> {
    const existing = await this.repo.findOne({ where: { id, userId } });
    if (!existing) return null;
    Object.assign(existing, patch as Partial<GoalOrmEntity>);
    return toDomain(await this.repo.save(existing));
  }

  async deleteForUser(id: string, userId: string): Promise<boolean> {
    const result = await this.repo.delete({ id, userId });
    return (result.affected ?? 0) > 0;
  }
}
