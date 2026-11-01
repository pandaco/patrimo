export interface Goal {
  id: string;
  userId: string;
  name: string;
  targetAmount: number;
  /** Date the user wants to reach the target by; null when open-ended. */
  targetDate: Date | null;
  /** Envelopes whose value counts toward the goal; empty means the whole financial wealth. */
  envelopeIds: string[];
  /** What the user puts aside for this goal each month. */
  monthlyContribution: number;
  createdAt: Date;
  updatedAt: Date;
}

export type GoalSeed = Omit<Goal, 'id' | 'createdAt' | 'updatedAt'>;
