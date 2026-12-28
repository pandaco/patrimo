import { beforeEach, describe, expect, it } from 'vitest';
import { PostponedService } from './postponed.service';

const DAY = 86_400_000;

describe('PostponedService', () => {
  beforeEach(() => localStorage.clear());

  it('hides a line for a while, then lets it come back', () => {
    const service = new PostponedService();
    service.postpone('a', 7, 0);
    expect(service.isPostponed('a', 6 * DAY)).toBe(true);
    expect(service.isPostponed('a', 7 * DAY)).toBe(false);
    expect(service.isPostponed('b', 0)).toBe(false);
  });

  it('remembers the choice, and drops the lines that came back', () => {
    new PostponedService().postpone('a', 1, 0);
    const reopened = new PostponedService();
    expect(reopened.isPostponed('a', 0)).toBe(true);
    reopened.postpone('b', 1, 2 * DAY);
    expect(Object.keys(JSON.parse(localStorage.getItem('patrimo:postponed') ?? ''))).toEqual(['b']);
  });

  it('starts empty when what was stored cannot be read', () => {
    localStorage.setItem('patrimo:postponed', 'null');
    expect(new PostponedService().isPostponed('a', 0)).toBe(false);
  });
});
