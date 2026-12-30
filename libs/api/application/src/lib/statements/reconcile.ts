import type { Transaction } from '@patrimo/api-domain';
import type { StatementStatusDto, TransactionTypeDto } from '@patrimo/contracts';

export interface Candidate {
  envelopeId: string | null;
  date: string;
  type: TransactionTypeDto;
  isin: string | null;
  quantity: number;
  amount: number;
}

const DAY_MS = 86_400_000;
const CLOSE_DAYS = 3;

const isTrade = (type: string): boolean => type === 'BUY' || type === 'SELL';
const daysBetween = (first: string, second: string): number =>
  Math.abs(new Date(first).getTime() - new Date(second).getTime()) / DAY_MS;

export interface Reconciliation {
  status: StatementStatusDto;
  /** Opération de Patrimo reconnue, pour apprendre le code ISIN d'un libellé. */
  match: Transaction | null;
}

/**
 * Chaque opération de Patrimo ne peut correspondre qu'une fois : deux achats
 * identiques le même jour restent deux achats. Les correspondances exactes sont
 * prises d'abord, les proches ensuite.
 */
export function reconcile(candidates: readonly Candidate[], existing: readonly Transaction[]): Reconciliation[] {
  const used = new Set<string>();
  const results: Reconciliation[] = candidates.map(() => ({ status: 'new', match: null }));

  const sameKind = (candidate: Candidate, row: Transaction): boolean =>
    !used.has(row.id) &&
    row.envelopeId === candidate.envelopeId &&
    row.type === candidate.type &&
    // Sans code ISIN (libellé Fortuneo), les montants seuls départagent.
    (!candidate.isin || row.etfIsin === candidate.isin);

  const dayOf = (row: Transaction): string => row.date.toISOString().slice(0, 10);

  const pass = (status: StatementStatusDto, matches: (candidate: Candidate, row: Transaction) => boolean) => {
    candidates.forEach((candidate, index) => {
      if (results[index].status !== 'new') return;
      const found = existing.find(row => sameKind(candidate, row) && matches(candidate, row));
      if (!found) return;
      used.add(found.id);
      results[index] = { status, match: found };
    });
  };

  pass('duplicate', (candidate, row) =>
    dayOf(row) === candidate.date &&
    Math.abs(Number(row.amount) - candidate.amount) < 0.011 &&
    (!isTrade(candidate.type) || Math.abs(Number(row.quantity) - candidate.quantity) < 0.001));

  pass('possible', (candidate, row) =>
    daysBetween(dayOf(row), candidate.date) <= CLOSE_DAYS &&
    Math.abs(Number(row.amount) - candidate.amount) <= Math.max(1, candidate.amount * 0.01));

  // Une opération saisie en une ligne et écrite en plusieurs par la banque, ou l'inverse.
  candidates.forEach((candidate, index) => {
    if (results[index].status !== 'new') return;
    const whole = existing.find(row =>
      sameKind(candidate, row) && dayOf(row) === candidate.date && isTrade(candidate.type) &&
      Number(row.quantity) > candidate.quantity);
    if (whole) results[index] = { status: 'possible', match: null };
  });

  return results;
}
