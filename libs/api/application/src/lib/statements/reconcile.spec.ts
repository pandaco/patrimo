import type { Transaction } from '@patrimo/api-domain';
import { Candidate, reconcile } from './reconcile';

const candidate = (patch: Partial<Candidate> = {}): Candidate => ({
  envelopeId: 'pea', date: '2026-03-10', type: 'DEPOSIT', isin: null, quantity: 0, amount: 100, ...patch,
});

const saved = (id: string, date: string, patch: Record<string, unknown> = {}): Transaction =>
  ({ id, envelopeId: 'pea', type: 'DEPOSIT', etfIsin: null, quantity: 0, amount: 100, date: new Date(date), ...patch }) as unknown as Transaction;

describe('reconcile', () => {
  const statuses = (candidates: Candidate[], existing: Transaction[]) => reconcile(candidates, existing).map(item => item.status);

  it('discards an operation already entered, once only', () => {
    expect(statuses([candidate(), candidate()], [saved('a', '2026-03-10')])).toEqual(['duplicate', 'new']);
  });

  it('flags a close date as possibly entered', () => {
    expect(statuses([candidate()], [saved('a', '2026-03-12')])).toEqual(['possible']);
  });

  it('gives the exact match before the close one', () => {
    expect(statuses([candidate({ date: '2026-03-11' }), candidate()], [saved('a', '2026-03-10')])).toEqual(['new', 'duplicate']);
  });

  it('flags a part of an order entered in one line', () => {
    const order = saved('a', '2026-03-10', { type: 'SELL', etfIsin: 'X', quantity: 30, amount: 300 });

    expect(statuses([candidate({ type: 'SELL', isin: 'X', quantity: 10 })], [order])).toEqual(['possible']);
  });

  it('keeps another account apart', () => {
    expect(statuses([candidate({ envelopeId: 'cto' })], [saved('a', '2026-03-10')])).toEqual(['new']);
  });
});
