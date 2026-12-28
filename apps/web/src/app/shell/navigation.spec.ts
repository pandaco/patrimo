import { parentOf, sectionOf } from './navigation';

describe('navigation', () => {
  it.each([
    ['/dashboard?account=abc', 'wealth'],
    ['/transactions?type=BUY', 'transactions'],
    ['/invest', 'invest'],
    ['/withdrawal?account=abc', 'withdrawal'],
    ['/analysis/', 'analysis'],
    ['/report', 'analysis'],
    ['/goals', 'goals'],
  ])('lights %s under %s', (url, id) => {
    expect(sectionOf(url)?.id).toBe(id);
  });

  it('lights nothing on the pages opened from the bell or the user menu', () => {
    expect(sectionOf('/alerts')).toBeNull();
    expect(sectionOf('/settings/funds')).toBeNull();
  });

  it('offers a way back only outside the menu pages', () => {
    expect(parentOf('/dashboard')).toBeNull();
    expect(parentOf('/invest/')).toBeNull();
    expect(parentOf('/report')?.route).toBe('/analysis');
    expect(parentOf('/settings/general')?.route).toBe('/dashboard');
  });
});
