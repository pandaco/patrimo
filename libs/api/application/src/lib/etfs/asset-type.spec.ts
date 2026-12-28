import type { Etf } from '@patrimo/api-domain';
import { assetTypeOf, assetTypeOfEnvelope } from './asset-type';

function etf(name: string, overrides: Partial<Etf> = {}) {
  return { name, index: '', alloc: 'Core' as const, ...overrides };
}

describe('assetTypeOf', () => {
  it.each([
    ['BNP S&P 500 UCITS', 'stocks'],
    ['PEA MSCI Europe', 'stocks'],
    ['PHYSICAL GOLD ETC', 'commodities'],
    ['VanEck Gold Miners', 'stocks'],
    ['CoinShares Physical Bitcoin ETC', 'crypto'],
    ['Core Euro Govt Bond', 'bonds'],
    ['FCPR Entrepreneurs et Rendement', 'private-equity'],
    ['SCPI Épargne Pierre', 'real-estate'],
  ])('reads « %s » as %s', (name, expected) => {
    expect(assetTypeOf(etf(name))).toBe(expected);
  });

  it('falls back on the allocation bucket when the name says nothing', () => {
    expect(assetTypeOf(etf('Support 12', { alloc: 'Obligations' }))).toBe('bonds');
    expect(assetTypeOf(etf('Support 12', { alloc: 'Matières premières' }))).toBe('commodities');
  });

  it('always prefers the type chosen by the user', () => {
    expect(assetTypeOf(etf('PHYSICAL GOLD ETC', { assetType: 'stocks' }))).toBe('stocks');
  });
});

describe('assetTypeOfEnvelope', () => {
  it('reads the account kind', () => {
    expect(assetTypeOfEnvelope('av')).toBe('euro-fund');
    expect(assetTypeOfEnvelope('livret')).toBe('savings');
    expect(assetTypeOfEnvelope('pee')).toBe('stocks');
  });
});
