import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from '../decimal.transformer';
import { UserOrmEntity } from './user.orm-entity';

@Entity({ name: 'goals' })
@Index('goals_user_id_idx', ['userId'])
export class GoalOrmEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @ManyToOne(() => UserOrmEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: UserOrmEntity;

  @Column({ type: 'varchar', length: 128 })
  name!: string;

  @Column({ name: 'target_amount', type: 'numeric', precision: 18, scale: 2, transformer: decimalTransformer })
  targetAmount!: number;

  @Column({ name: 'target_date', type: 'date', nullable: true })
  targetDate!: Date | null;

  @Column({ name: 'envelope_ids', type: 'jsonb', default: () => `'[]'` })
  envelopeIds!: string[];

  @Column({ name: 'monthly_contribution', type: 'numeric', precision: 18, scale: 2, default: 0, transformer: decimalTransformer })
  monthlyContribution!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
