import type { WealthLineDto } from '@patrimo/contracts';
import type { Envelope, Etf, Transaction } from '@patrimo/data-access';
import { describe, expect, it } from 'vitest';
import { ValueTarget, brokerageFee, heldQuantity, latest, missingCash, planValue, shiftedBalances, suggestedFees, valueTargets } from './entry';

const operation = (overrides: Partial<Transaction>): Transaction => ({
  id: 't', envelope: 'pea', etf: 'ESE', type: 'BUY', date: '2026-06-01', qty: 1, price: 10, fees: 0, taxes: 0, amount: 10, ...overrides,
} as Transaction);

const line = (overrides: Partial<WealthLineDto>): WealthLineDto => ({
  id: 'line', envelopeId: 'av', isin: null, label: 'Linxea', assetType: 'euro-fund', value: 1000,
  openingValue: 0, gain: null, capital: [], unrealisedGain: null, series: [], ...overrides,
});

const account = (overrides: Partial<Envelope>) => ({ id: 'av', label: 'Linxea', broker: 'Linxea', ...overrides }) as Envelope;

const target = (overrides: Partial<ValueTarget>): ValueTarget => ({
  id: 'line', label: 'Linxea', accountId: 'av', current: 1000, kind: 'interest', isin: null, quantity: 0, declaredValue: 1000, ...overrides,
});

describe('entry — trade defaults', () => {
  it('applies the Fortuneo scale, and no fee without an amount', () => {
    expect(brokerageFee(0)).toBe(0);
    expect(brokerageFee(500)).toBe(0.99);
    expect(brokerageFee(1000)).toBe(3.5);
  });

  it('suggests the fee of the last order when the broker scale is unknown', () => {
    const operations = [
      operation({ envelope: 'cto', date: '2026-01-01', fees: 2 }),
      operation({ envelope: 'cto', date: '2026-05-01', fees: 1 }),
      operation({ envelope: 'pea', date: '2026-06-01', fees: 9 }),
    ];
    expect(suggestedFees({ id: 'cto', broker: 'Trade Republic' }, operations, 300)).toBe(1);
    expect(suggestedFees({ id: 'pea', broker: 'Fortuneo' }, operations, 300)).toBe(0.99);
    expect(suggestedFees({ id: 'new', broker: 'Autre' }, operations, 300)).toBe(0);
  });

  it('keeps the first of two operations of the same day', () => {
    const operations = [operation({ id: 'a' }), operation({ id: 'b' }), operation({ id: 'old', date: '2026-01-01' })];
    expect(latest(operations, () => true)?.id).toBe('a');
    expect(latest(operations, () => false)).toBeNull();
  });

  it('counts what the account holds, per account and per support', () => {
    const operations = [
      operation({ qty: 0.1 }), operation({ qty: 0.2 }), operation({ type: 'SELL', qty: 0.1 }),
      operation({ envelope: 'cto', qty: 5 }), operation({ type: 'DIVIDEND', qty: 1 }),
    ];
    expect(heldQuantity(operations, 'pea', 'ESE')).toBe(0.2);
    expect(heldQuantity(operations, 'pea', 'AUTRE')).toBe(0);
  });
});

describe('entry — what can be valued by hand', () => {
  const fcpr = { isin: 'FCPR', valuation: { price: 100, date: '2026-01-01' } } as unknown as Etf;
  const listed = { isin: 'ESE' } as Etf;

  it('offers unlisted holdings and manual balances, never a listed fund or cash', () => {
    const operations = [operation({ envelope: 'av', etf: 'FCPR', qty: 10 })];
    const targets = valueTargets([
      line({ id: 'fcpr', isin: 'FCPR', label: 'FCPR Avenir', assetType: 'private-equity' }),
      line({ id: 'fund', label: 'Fonds euros' }),
      line({ id: 'ese', isin: 'ESE', assetType: 'stocks' }),
      line({ id: 'cash', assetType: 'cash' }),
      line({ id: 'orphan', envelopeId: 'gone' }),
    ], [account({ declaredValue: 900 })], [fcpr, listed], operations);

    expect(targets.map(item => [item.id, item.kind])).toEqual([['fcpr', 'unit'], ['fund', 'interest']]);
    expect(targets[0]).toMatchObject({ quantity: 10, label: 'FCPR Avenir (Linxea)' });
    // La valeur saisie n'est plus lue dès le premier achat : la réécrire ne servirait à rien.
    expect(targets[1].declaredValue).toBeNull();
  });

  it('treats gold, property or crypto as a plain value', () => {
    const [gold] = valueTargets([line({ envelopeId: 'or', label: 'Or', assetType: 'commodities' })],
      [account({ id: 'or', label: 'Or', declaredValue: 800 })], [], []);
    expect(gold).toMatchObject({ kind: 'declared', label: 'Or', declaredValue: 800 });
  });
});

describe('entry — new value', () => {
  it('records the rise of a euro fund as interest and keeps the entered value in step', () => {
    expect(planValue(target({}), 1025.5)).toEqual({ unitPrice: null, interest: 25.5, declaredValue: 1025.5 });
    expect(planValue(target({}), 1000)).toEqual({ unitPrice: null, interest: 0, declaredValue: 1000 });
  });

  it('only writes interest when the balance is calculated from the operations', () => {
    const calculated = target({ declaredValue: null });
    expect(planValue(calculated, 1025)).toEqual({ unitPrice: null, interest: 25, declaredValue: null });
    expect(planValue(calculated, 900)).toBeNull();
  });

  it('never turns a first value into a gain', () => {
    expect(planValue(target({ current: 0, declaredValue: null }), 5000)).toEqual({ unitPrice: null, interest: 0, declaredValue: 5000 });
  });

  it('spreads the value of an unlisted fund over its units', () => {
    expect(planValue(target({ kind: 'unit', quantity: 3 }), 100)?.unitPrice).toBe(33.333333);
    expect(planValue(target({ kind: 'unit', quantity: 3 }), 0)).toBeNull();
  });

  it('refuses a negative value', () => {
    expect(planValue(target({ kind: 'declared' }), -1)).toBeNull();
    expect(planValue(target({ kind: 'declared' }), 0)?.declaredValue).toBe(0);
  });
});

describe('entry — deposit or withdrawal on hand-entered amounts', () => {
  const savings = account({ declaredValue: 1000, declaredContributions: 900, updatedOn: '2026-06-01' });

  it('moves the value and the contributions together', () => {
    expect(shiftedBalances(savings, [], 200, '2026-06-01')).toEqual({ declaredValue: 1200, declaredContributions: 1100 });
    expect(shiftedBalances(savings, [], -5000, '2026-07-01')).toEqual({ declaredValue: 0, declaredContributions: 0 });
  });

  it('ignores an operation older than the last entry: it is already in it', () => {
    expect(shiftedBalances(savings, [], 200, '2026-05-31')).toEqual({});
  });

  it('leaves the value alone once the account holds purchases', () => {
    const operations = [operation({ envelope: 'av' })];
    expect(shiftedBalances(savings, operations, 200, '2026-07-01')).toEqual({ declaredContributions: 1100 });
  });
});

describe('entry — cash missing for a purchase', () => {
  const pea = { id: 'pea', glyph: 'pea' as const };
  const op = (date: string, type: Transaction['type'], amount: number) =>
    operation({ date, type, amount, fees: 0, taxes: 0, envelope: 'pea' });
  const buy = (date: string, amount: number) => [{ date, amount }];

  it('counts the cash of the day of the purchase, not of today', () => {
    const later = [op('2027-03-01', 'DEPOSIT', 500)];
    expect(missingCash(pea, later, buy('2027-02-01', 300))).toEqual({ amount: 300, tracked: true });
    expect(missingCash(pea, later, buy('2027-03-01', 300))).toBeNull();
  });

  it('does not spend twice what a later purchase already used', () => {
    const spent = [op('2027-01-01', 'DEPOSIT', 500), op('2027-03-01', 'BUY', 400)];
    expect(missingCash(pea, spent, buy('2027-02-01', 300))).toEqual({ amount: 200, tracked: true });
  });

  it('lets a payment noted with the purchases pay only those made from its date on', () => {
    const purchases = [{ date: '2027-01-08', amount: 100 }, { date: '2027-01-20', amount: 100 }];
    expect(missingCash(pea, [], purchases, [{ date: '2027-01-15', amount: 200 }])).toEqual({ amount: 100, tracked: true });
  });
});
