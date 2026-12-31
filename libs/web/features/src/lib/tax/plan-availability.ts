import type { PaymentOrigin } from '@patrimo/data-access';

/** Épargne salariale : ce qui est déjà disponible, et ce qui se libère ensuite. */
export interface PlanOperation {
  type: string;
  etf: string | null;
  qty: number;
  amount: number;
  origin?: PaymentOrigin | null;
  availableOn?: string | null;
}

export interface PlanAvailability {
  /** Valeur retirable aujourd'hui. */
  available: number;
  later: { date: string; value: number }[];
  /** Total versé par origine, retraits non déduits. */
  paid: { label: string; amount: number }[];
}

const ORIGINS: Record<PaymentOrigin, string> = {
  'profit-sharing': 'Participation',
  incentive: 'Intéressement',
  'employer-match': 'Abondement',
  voluntary: 'Versements volontaires',
  'value-sharing': 'Prime de partage de la valeur',
};

/** `priceOf` : valeur actuelle d'une part. `null` quand aucune opération ne porte de date de disponibilité. */
export function planAvailability(
  operations: readonly PlanOperation[],
  priceOf: (isin: string) => number,
  today: string,
): PlanAvailability | null {
  if (!operations.some(operation => operation.availableOn)) return null;

  const units = new Map<string, number>();
  for (const { type, etf, qty, availableOn } of operations) {
    if (!etf || (type !== 'BUY' && type !== 'SELL')) continue;
    const key = `${availableOn ?? ''}|${etf}`;
    units.set(key, (units.get(key) ?? 0) + (type === 'BUY' ? qty : -qty));
  }

  let available = 0;
  const later = new Map<string, number>();
  for (const [key, quantity] of units) {
    if (quantity < 0.0001) continue;
    const [date, isin] = key.split('|');
    const value = quantity * priceOf(isin);
    if (date <= today) available += value;
    else later.set(date, (later.get(date) ?? 0) + value);
  }

  const paid = new Map<string, number>();
  for (const { type, amount, origin } of operations) {
    if (type !== 'DEPOSIT') continue;
    const label = origin ? ORIGINS[origin] : 'Origine inconnue';
    paid.set(label, (paid.get(label) ?? 0) + amount);
  }

  return {
    available,
    later: [...later].sort(([first], [second]) => first.localeCompare(second)).map(([date, value]) => ({ date, value })),
    paid: [...paid].map(([label, amount]) => ({ label, amount })),
  };
}
