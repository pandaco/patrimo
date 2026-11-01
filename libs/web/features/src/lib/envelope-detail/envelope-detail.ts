import type { PeriodVariationDto, VariationDto } from '@patrimo/contracts';
import type { Transaction } from '@patrimo/data-access';

const RECENT_COUNT = 8;

export interface EnvelopePositionRow extends VariationDto {
  id: string;
  label: string;
}

export interface EnvelopeDetail {
  /** Positions held in this envelope, with the figures of this envelope alone, largest first. */
  positions: EnvelopePositionRow[];
  /** Latest operations of the envelope, newest first. */
  recent: Transaction[];
  totals: {
    deposited: number;
    withdrawn: number;
    /** Dividends and interest credited. */
    income: number;
    /** Brokerage fees and taxes withheld on trades. */
    costs: number;
  };
}

/** What the envelope page shows, built from the shared variation payload and the operations. */
export function envelopeDetail(envelopeId: string, variation: PeriodVariationDto, transactions: readonly Transaction[]): EnvelopeDetail {
  const positions: EnvelopePositionRow[] = [];
  for (const position of variation.positions) {
    const held = position.byEnvelope.find(row => row.id === envelopeId);
    if (held) positions.push({ ...held, id: position.id, label: position.label });
  }
  positions.sort((a, b) => b.value - a.value);

  const own = transactions.filter(t => t.envelope === envelopeId);
  const recent = own.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, RECENT_COUNT);

  const totals = { deposited: 0, withdrawn: 0, income: 0, costs: 0 };
  for (const t of own) {
    if (t.type === 'DEPOSIT') totals.deposited += t.amount;
    else if (t.type === 'WITHDRAWAL') totals.withdrawn += t.amount;
    else if (t.type === 'DIVIDEND' || t.type === 'INTEREST') totals.income += t.amount;
    else totals.costs += (t.fees ?? 0) + (t.taxes ?? 0);
  }
  return { positions, recent, totals };
}
