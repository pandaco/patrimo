/** Épargne salariale : prix d'achat moyen des parts encore détenues, base de la plus-value fiscale. */
export interface BasisOperation {
  type: string;
  amount: number;
  date?: string;
  etf?: string | null;
  qty?: number;
}

/** Prix d'achat repris du gestionnaire du plan, à une date : il vaut mieux qu'un calcul sans l'historique. */
export interface BasisReference {
  basis: number;
  date: string;
}

/**
 * Chaque sortie emporte le prix moyen de ses parts. Un arbitrage le reporte sur le nouveau fonds,
 * un versement ajoute son montant, abondement et primes compris.
 */
export function planBasis(operations: readonly BasisOperation[], reference?: BasisReference | null): number | null {
  const funds = new Map<string, { units: number; cost: number }>();
  const total = (): number => [...funds.values()].reduce((sum, fund) => sum + fund.cost, 0);
  let pending = reference ?? null;
  const adopt = (): void => {
    const computed = total();
    if (!pending || computed <= 0) return;
    for (const fund of funds.values()) fund.cost *= pending.basis / computed;
    pending = null;
  };

  const days = [...new Set(operations.map(operation => operation.date ?? ''))].sort();
  for (const day of days) {
    if (pending && day > pending.date) adopt();
    const own = operations.filter(operation => (operation.date ?? '') === day);
    const sumOf = (type: string): number =>
      own.reduce((sum, operation) => (operation.type === type ? sum + operation.amount : sum), 0);

    let removed = 0;
    for (const { type, etf, qty } of own) {
      const fund = etf ? funds.get(etf) : undefined;
      if (type !== 'SELL' || !fund || !qty || fund.units <= 0) continue;
      const share = Math.min(1, qty / fund.units);
      removed += fund.cost * share;
      fund.cost -= fund.cost * share;
      fund.units -= qty;
    }

    const sold = sumOf('SELL');
    const bought = sumOf('BUY');
    // La part des ventes qui ne sort pas du plan est réinvestie avec son prix d'achat.
    const moved = sold > 0 ? removed * Math.max(0, sold - sumOf('WITHDRAWAL')) / sold : 0;
    const added = sumOf('DEPOSIT') + moved;
    for (const { type, etf, qty, amount } of own) {
      if (type !== 'BUY' || !etf || !qty) continue;
      const fund = funds.get(etf) ?? { units: 0, cost: 0 };
      fund.units += qty;
      fund.cost += added > 0 ? amount * added / bought : amount;
      funds.set(etf, fund);
    }
  }
  adopt();

  const basis = total();
  return basis > 0 ? Math.round(basis * 100) / 100 : null;
}
