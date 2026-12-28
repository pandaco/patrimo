import { parentOf, sectionOf } from './navigation';

describe('navigation', () => {
  it.each([
    ['/dashboard', 'wealth'],
    ['/wealth/abc', 'wealth'],
    ['/transactions?type=BUY', 'transactions'],
    ['/goals', 'goals'],
    ['/tools', 'tools'],
    ['/tools/analyses/indicators', 'tools'],
    ['/wealth', 'tools'],
    ['/portfolio?isin=FR0010315770', 'tools'],
    ['/settings/general', 'tools'],
  ])('lights %s under %s', (url, id) => {
    expect(sectionOf(url)?.id).toBe(id);
  });

  it('offers a way back only below the four menu pages', () => {
    expect(parentOf('/dashboard')).toBeNull();
    expect(parentOf('/tools/')).toBeNull();
    expect(parentOf('/tools/dca')?.route).toBe('/tools');
    expect(parentOf('/wealth/abc')?.route).toBe('/dashboard');
  });
});
