import type { PeriodVariationDto, VariationDto } from '@patrimo/contracts';
import type { Transaction } from '@patrimo/data-access';
import { describe, expect, it } from 'vitest';
import { envelopeDetail } from './envelope-detail';

function row(value: number, variation: number | null = 0): VariationDto {
  return { value, pnl: value / 10, pnlPct: 10, variation, variationPct: variation === null ? null : 1, capitalBase: value };
}

function transaction(overrides: Partial<Transaction>): Transaction {
  return {
    id: crypto.randomUUID(), date: '2026-01-01', type: 'DEPOSIT', envelope: 'env-1', etf: null,
    qty: 0, price: null, fees: 0, taxes: 0, amount: 0, transferId: null, ...overrides,
  };
}

const variation: PeriodVariationDto = {
  period: 'YTD',
  total: row(0), positionsTotal: row(0), envelopes: [],
  positions: [
    { id: 'ESE', label: 'BNP S&P 500', ...row(800), series: [], byEnvelope: [{ id: 'env-1', label: 'PEA', ...row(300, 5) }, { id: 'env-2', label: 'CTO', ...row(500) }] },
    { id: 'PAEEM', label: 'PEA Emergent', ...row(900), series: [], byEnvelope: [{ id: 'env-1', label: 'PEA', ...row(900, -4) }] },
    { id: 'GOLD', label: 'Or', ...row(100), series: [], byEnvelope: [{ id: 'env-2', label: 'CTO', ...row(100) }] },
  ],
};

describe('envelopeDetail', () => {
  it('lists only the positions held in the envelope, with that envelope\'s own figures, largest first', () => {
    const { positions } = envelopeDetail('env-1', variation, []);
    expect(positions.map(p => p.label)).toEqual(['PEA Emergent', 'BNP S&P 500']);
    // 300 € of ESE held here, not the 800 € held across envelopes.
    expect(positions[1].value).toBe(300);
    expect(positions[1].variation).toBe(5);
  });

  it('returns no position for an envelope that holds none', () => {
    expect(envelopeDetail('env-9', variation, []).positions).toEqual([]);
  });

  it('keeps the latest operations of the envelope only, newest first', () => {
    const transactions = [
      transaction({ id: 'old', date: '2025-01-01' }),
      transaction({ id: 'new', date: '2026-03-01' }),
      transaction({ id: 'other', date: '2026-04-01', envelope: 'env-2' }),
      ...Array.from({ length: 10 }, (_, i) => transaction({ id: `mid-${i}`, date: `2026-02-${String(i + 1).padStart(2, '0')}` })),
    ];
    const { recent } = envelopeDetail('env-1', variation, transactions);
    expect(recent).toHaveLength(8);
    expect(recent[0].id).toBe('new');
    expect(recent.some(t => t.id === 'other')).toBe(false);
  });

  it('totals what went in and out of the envelope, its income and its costs', () => {
    const transactions = [
      transaction({ type: 'DEPOSIT', amount: 1000 }),
      transaction({ type: 'DEPOSIT', amount: 500 }),
      transaction({ type: 'WITHDRAWAL', amount: 200 }),
      transaction({ type: 'DIVIDEND', amount: 12 }),
      transaction({ type: 'INTEREST', amount: 8 }),
      transaction({ type: 'BUY', amount: 400, fees: 1.5, taxes: 0.5 }),
      transaction({ type: 'SELL', amount: 100, fees: 1 }),
      transaction({ type: 'DEPOSIT', amount: 9999, envelope: 'env-2' }),
    ];
    expect(envelopeDetail('env-1', variation, transactions).totals).toEqual({
      deposited: 1500, withdrawn: 200, income: 20, costs: 3,
    });
  });
});
