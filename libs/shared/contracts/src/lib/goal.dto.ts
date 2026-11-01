export interface GoalDto {
  id: string;
  name: string;
  targetAmount: number;
  /** ISO date (YYYY-MM-DD), null for an open-ended goal. */
  targetDate: string | null;
  /** Envelopes counted toward the goal; empty means the whole financial wealth. */
  envelopeIds: string[];
  /** Monthly amount put aside for this goal. */
  monthlyContribution: number;
}

export interface CreateGoalDto {
  name: string;
  targetAmount: number;
  targetDate?: string | null;
  envelopeIds?: string[];
  monthlyContribution?: number;
}

export type UpdateGoalDto = Partial<CreateGoalDto>;
