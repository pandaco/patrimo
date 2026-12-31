import { AccountActivity, AccountOperation, accountContributions, legalCeiling, paymentsOf, regulatedSavings } from './contributions';

const operation = (type: string, amount: number, costs: Partial<AccountOperation> = {}): AccountOperation =>
  ({ type, amount, fees: 0, taxes: 0, ...costs });

const account = (overrides: Partial<AccountActivity>): AccountActivity => ({
  id: 'account', glyph: 'pea', code: 'PEA', label: 'PEA', value: 0, plafond: null, operations: [], ...overrides,
});

const contributions = (own: AccountActivity, ...others: AccountActivity[]) => accountContributions(own, [own, ...others]);

describe('legalCeiling', () => {
  it.each([
    ['pea', 'PEA', 'PEA Fortuneo', 150_000],
    ['peapme', 'PEA-PME', 'PEA-PME', 225_000],
    ['livret', 'LA', 'Livret A Boursorama', 22_950],
    ['livret', 'LDDS', 'Mon livret', 12_000],
    ['livret', 'LDD', 'Développement durable', 12_000],
    ['livret', 'LEP', 'LEP', 10_000],
    ['livret', 'LJ', 'Livret Jeune', 1_600],
  ])('%s « %s » « %s »', (glyph, code, label, expected) => {
    expect(legalCeiling({ glyph, code, label })).toBe(expected);
  });

  it.each([
    ['cto', 'CTO', 'CTO Trade Republic'],
    ['av', 'AV', 'Linxea'],
    ['per', 'PER', 'PER'],
    ['livret', 'SL', 'Livret Avantage'],
    // Le nom ne suffit pas : c'est le type du compte qui décide.
    ['cto', 'LEP', 'LEP'],
  ])('has none for %s « %s » « %s »', (glyph, code, label) => {
    expect(legalCeiling({ glyph, code, label })).toBeNull();
  });

  it('knows the rate of the regulated accounts', () => {
    expect(regulatedSavings({ glyph: 'livret', code: 'LEP', label: 'LEP' })?.ratePct).toBe(2.5);
    expect(regulatedSavings({ glyph: 'livret', code: 'PEL', label: 'PEL' })?.ratePct).toBeNull();
  });
});

describe('paymentsOf', () => {
  it('adds the deposits up without netting the withdrawals', () => {
    expect(paymentsOf([operation('DEPOSIT', 1000), operation('WITHDRAWAL', 300), operation('DEPOSIT', 500), operation('BUY', 900)]))
      .toEqual({ paidIn: 1500, withdrawn: 300, source: 'deposits' });
  });

  it('keeps the deposits when the purchases exceed them by a rounding', () => {
    expect(paymentsOf([operation('DEPOSIT', 100), operation('BUY', 100.01)]))
      .toEqual({ paidIn: 100, withdrawn: 0, source: 'deposits' });
  });

  it('falls back on the purchases, costs included, when the deposits are missing', () => {
    expect(paymentsOf([operation('BUY', 1000, { fees: 2 }), operation('SELL', 400, { fees: 1, taxes: 1 })]))
      .toEqual({ paidIn: 604, withdrawn: 0, source: 'purchases' });
  });

  it('prefers the typed total, and knows nothing without any', () => {
    expect(paymentsOf([operation('DEPOSIT', 1000)], 1200)).toEqual({ paidIn: 1200, withdrawn: 0, source: 'declared' });
    expect(paymentsOf([operation('INTEREST', 10)])).toBeNull();
  });
});

describe('accountContributions', () => {
  it('measures a PEA on its payments, not on its gains', () => {
    const { ceiling, gain } = contributions(account({ value: 52_500.5, operations: [operation('DEPOSIT', 50_000.25)] }));
    expect(ceiling).toMatchObject({ limit: 150_000, used: 50_000.25, basis: 'payments', sharedWith: null });
    expect(ceiling?.remaining).toBeCloseTo(99_999.75);
    expect(gain).toBeCloseTo(2_500.25);
  });

  it('gives no room back after a withdrawal, but counts it in the gain', () => {
    const { ceiling, gain } = contributions(account({
      value: 150_000, operations: [operation('DEPOSIT', 100_000), operation('WITHDRAWAL', 30_000)],
    }));
    expect(ceiling?.remaining).toBe(50_000);
    expect(gain).toBe(80_000);
  });

  it('shares 225 000 € between the PEA and the PEA-PME', () => {
    const pea = account({ id: 'pea', value: 1, operations: [operation('DEPOSIT', 140_000)] });
    const small = account({ id: 'pme', glyph: 'peapme', code: 'PEA-PME', label: 'PEA-PME', value: 1, operations: [operation('DEPOSIT', 80_000)] });
    expect(contributions(small, pea).ceiling).toMatchObject({ limit: 225_000, used: 220_000, remaining: 5_000, sharedWith: 'PEA' });
    expect(contributions(pea, small).ceiling).toMatchObject({ limit: 150_000, used: 140_000, remaining: 5_000, sharedWith: 'PEA-PME' });
  });

  it('does not mention the PEA-PME while it takes no room from the PEA', () => {
    const pea = account({ id: 'pea', value: 1, operations: [operation('DEPOSIT', 60_000)] });
    const small = account({ id: 'pme', glyph: 'peapme', value: 1, operations: [operation('DEPOSIT', 3_000)] });
    expect(contributions(pea, small).ceiling).toMatchObject({ remaining: 90_000, sharedWith: null });
  });

  it('does not guess who shares with whom when there are two PEA', () => {
    const mine = account({ id: 'mine', value: 1, operations: [operation('DEPOSIT', 140_000)] });
    const theirs = account({ id: 'theirs', value: 1, operations: [operation('DEPOSIT', 140_000)] });
    const small = account({ id: 'pme', glyph: 'peapme', value: 1, operations: [operation('DEPOSIT', 10_000)] });
    expect(contributions(small, mine, theirs).ceiling).toMatchObject({ used: 10_000, sharedWith: null });
  });

  it('measures a savings account on its balance, interest included', () => {
    const livret = account({ glyph: 'livret', code: 'Livret A', label: 'Livret A', value: 23_400, declaredContributions: 22_950 });
    expect(contributions(livret)).toMatchObject({
      ceiling: { limit: 22_950, used: 23_400, remaining: 0, basis: 'balance' }, gain: 450,
    });
    const followed = account({ glyph: 'livret', code: 'LDDS', label: 'LDDS', operations: [operation('DEPOSIT', 5_000), operation('INTEREST', 80)] });
    expect(contributions(followed).ceiling).toMatchObject({ used: 5_080, remaining: 6_920 });
  });

  it('lets a typed ceiling win over the legal one', () => {
    expect(contributions(account({ plafond: 20_000 })).ceiling).toMatchObject({ limit: 20_000, used: 0, remaining: 20_000 });
  });

  it('has no ceiling on an ordinary account, and still measures the gain', () => {
    expect(contributions(account({
      glyph: 'cto', code: 'CTO', value: 12_424, operations: [operation('DEPOSIT', 30_320), operation('WITHDRAWAL', 18_400)],
    }))).toMatchObject({ ceiling: null, gain: 504 });
  });

  it('does not make a gain up when only the purchases are known', () => {
    expect(contributions(account({ value: 4_210, operations: [operation('BUY', 484)] })))
      .toMatchObject({ payments: { paidIn: 484, source: 'purchases' }, ceiling: { used: 484 }, gain: null });
  });

  it('stays silent rather than showing an empty bar when the payments are unknown', () => {
    expect(contributions(account({ value: 5_000 }))).toEqual({ payments: null, ceiling: null, gain: null });
  });
});
