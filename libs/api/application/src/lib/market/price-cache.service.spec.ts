import { historyTtlSeconds } from './price-cache.service';

describe('historyTtlSeconds', () => {
  it('expires at the next 6 am so that yesterday\'s close is never missing', () => {
    expect(historyTtlSeconds(new Date(2026, 11, 24, 22, 0))).toBe(8 * 3600);
    expect(historyTtlSeconds(new Date(2026, 11, 24, 5, 0))).toBe(3600);
  });
});
