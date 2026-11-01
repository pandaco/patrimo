import { DataSource } from 'typeorm';
import type { GoalSeed } from '@patrimo/api-domain';
import { TypeOrmGoalRepository } from './typeorm-goal.repository';
import { GoalOrmEntity } from '../orm-entities/goal.orm-entity';
import {
  createIntegrationDataSource,
  insertUser,
  truncateAllTables,
} from '../testing/integration-harness';

describe('TypeOrmGoalRepository (integration)', () => {
  let dataSource: DataSource;
  let repository: TypeOrmGoalRepository;
  let userA: string;
  let userB: string;

  beforeAll(async () => {
    dataSource = await createIntegrationDataSource();
    repository = new TypeOrmGoalRepository(dataSource.getRepository(GoalOrmEntity));
  }, 30_000);

  afterAll(async () => {
    await dataSource.destroy();
  });

  beforeEach(async () => {
    await truncateAllTables(dataSource);
    userA = (await insertUser(dataSource)).id;
    userB = (await insertUser(dataSource)).id;
  });

  function seed(userId: string, overrides: Partial<GoalSeed> = {}): GoalSeed {
    return {
      userId,
      name: 'Apport maison',
      targetAmount: 40_000,
      targetDate: new Date('2030-06-01'),
      envelopeIds: [],
      monthlyContribution: 500,
      ...overrides,
    };
  }

  it('round-trips the amounts as numbers, the date as a Date and the envelope list', async () => {
    const created = await repository.create(seed(userA, { envelopeIds: ['11111111-1111-1111-1111-111111111111'] }));

    expect(created.targetAmount).toBe(40_000);
    expect(created.monthlyContribution).toBe(500);
    expect(created.targetDate).toBeInstanceOf(Date);
    expect(created.envelopeIds).toEqual(['11111111-1111-1111-1111-111111111111']);
  });

  it('keeps an open-ended goal without a date', async () => {
    const created = await repository.create(seed(userA, { targetDate: null }));
    expect(created.targetDate).toBeNull();
  });

  it('scopes findByUserId to the owner, oldest first', async () => {
    await repository.create(seed(userA));
    await repository.create(seed(userA, { name: 'Voiture' }));
    await repository.create(seed(userB, { name: 'Autre' }));

    const forA = await repository.findByUserId(userA);
    expect(forA.map(goal => goal.name)).toEqual(['Apport maison', 'Voiture']);
  });

  it('refuses update and delete from another user', async () => {
    const created = await repository.create(seed(userA));

    await expect(repository.updateForUser(created.id, userB, { targetAmount: 1 })).resolves.toBeNull();
    await expect(repository.deleteForUser(created.id, userB)).resolves.toBe(false);

    const [untouched] = await repository.findByUserId(userA);
    expect(untouched.targetAmount).toBe(40_000);
  });

  it('updates only the patched fields for the owner and deletes for the owner', async () => {
    const created = await repository.create(seed(userA));

    const updated = await repository.updateForUser(created.id, userA, { targetAmount: 45_000 });
    expect(updated?.targetAmount).toBe(45_000);
    expect(updated?.monthlyContribution).toBe(500);

    await expect(repository.deleteForUser(created.id, userA)).resolves.toBe(true);
    await expect(repository.findByUserId(userA)).resolves.toEqual([]);
  });
});
