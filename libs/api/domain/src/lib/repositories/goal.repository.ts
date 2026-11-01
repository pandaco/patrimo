import { Goal, GoalSeed } from '../entities/goal.entity';

export const GOAL_REPOSITORY = 'GOAL_REPOSITORY';

export interface GoalRepository {
  findByUserId(userId: string): Promise<Goal[]>;
  create(seed: GoalSeed): Promise<Goal>;
  /** Apply `patch` to the goal iff it belongs to `userId`. */
  updateForUser(id: string, userId: string, patch: Partial<GoalSeed>): Promise<Goal | null>;
  /** Delete the goal iff it belongs to `userId`. */
  deleteForUser(id: string, userId: string): Promise<boolean>;
}
