import { Goal, GoalRepository } from '@patrimo/api-domain';
import { GoalService } from './goal.service';

function goal(overrides: Partial<Goal> = {}): Goal {
  return {
    id: 'goal-1', userId: 'user-1', name: 'Apport maison', targetAmount: 40_000,
    targetDate: new Date('2030-06-01T00:00:00Z'), envelopeIds: ['env-1'], monthlyContribution: 500,
    createdAt: new Date(), updatedAt: new Date(), ...overrides,
  };
}

describe('GoalService', () => {
  let repository: jest.Mocked<GoalRepository>;
  let service: GoalService;

  beforeEach(() => {
    repository = {
      findByUserId: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      updateForUser: jest.fn(),
      deleteForUser: jest.fn(),
    };
    service = new GoalService(repository);
  });

  it('lists the goals of the user with ISO dates and no internal field', async () => {
    repository.findByUserId.mockResolvedValue([goal(), goal({ id: 'goal-2', targetDate: null })]);

    const goals = await service.listForUser('user-1');

    expect(repository.findByUserId).toHaveBeenCalledWith('user-1');
    expect(goals[0]).toEqual({
      id: 'goal-1', name: 'Apport maison', targetAmount: 40_000, targetDate: '2030-06-01',
      envelopeIds: ['env-1'], monthlyContribution: 500,
    });
    expect(goals[1].targetDate).toBeNull();
  });

  it('creates a goal for the user, an open-ended one on the whole wealth by default', async () => {
    repository.create.mockResolvedValue(goal({ targetDate: null, envelopeIds: [], monthlyContribution: 0 }));

    await service.create('user-1', { name: 'Apport maison', targetAmount: 40_000 });

    expect(repository.create).toHaveBeenCalledWith({
      userId: 'user-1', name: 'Apport maison', targetAmount: 40_000,
      targetDate: null, envelopeIds: [], monthlyContribution: 0,
    });
  });

  it('turns the date of a created goal into a Date', async () => {
    repository.create.mockResolvedValue(goal());

    await service.create('user-1', { name: 'X', targetAmount: 1, targetDate: '2031-01-15' });

    expect(repository.create.mock.calls[0][0].targetDate).toEqual(new Date('2031-01-15'));
  });

  it('patches only the given fields and lets the date be cleared', async () => {
    repository.updateForUser.mockResolvedValue(goal());

    await service.update('goal-1', 'user-1', { targetAmount: 45_000, targetDate: null });

    expect(repository.updateForUser).toHaveBeenCalledWith('goal-1', 'user-1', { targetAmount: 45_000, targetDate: null });
  });

  it('returns null when the goal does not belong to the user', async () => {
    repository.updateForUser.mockResolvedValue(null);
    await expect(service.update('goal-1', 'other', { name: 'Y' })).resolves.toBeNull();
  });

  it('deletes through the repository, scoped to the user', async () => {
    repository.deleteForUser.mockResolvedValue(true);
    await expect(service.delete('goal-1', 'user-1')).resolves.toBe(true);
    expect(repository.deleteForUser).toHaveBeenCalledWith('goal-1', 'user-1');
  });
});
