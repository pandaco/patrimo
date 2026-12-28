import { catchUp } from './account-plan';

export interface TargetFund {
  isin: string;
  ticker: string;
  name: string;
  price: number;
  /** Valeur détenue dans le compte. */
  value: number;
  /** Part visée, en %. */
  target: number;
  /** Faux quand le compte choisi ne peut pas l'acheter (fonds hors PEA). */
  allowed: boolean;
}

export interface PlannedOrder extends TargetFund {
  /** Part actuelle, en %. */
  share: number;
  quantity: number;
  cost: number;
  /** Part après l'achat, en %. */
  shareAfter: number;
}

export interface OrderPlan {
  orders: PlannedOrder[];
  spent: number;
  left: number;
}

const cents = (amount: number) => Math.round(amount * 100) / 100;

/**
 * Répartit un montant entre les fonds visés, sans jamais rien vendre : le plus en
 * retard reçoit le plus. Un PEA n'achète que des parts entières, d'où un reste.
 */
export function planOrders(funds: readonly TargetFund[], amount: number, wholeShares: boolean): OrderPlan {
  const held = funds.reduce((sum, fund) => sum + fund.value, 0);
  const budget = Math.max(0, amount);
  // Un fonds qu'on ne peut pas acheter garde sa part visée, mais laisse son argent aux autres.
  const buyable = funds.map(fund => fund.allowed && fund.price > 0);
  const ideal = catchUp(funds, budget).map((money, i) => (buyable[i] ? money : 0));
  const reachable = ideal.reduce((sum, money) => sum + money, 0);
  const wanted = ideal.map(money => (reachable > 0 ? (money / reachable) * budget : 0));

  const quantities = wanted.map((money, i) => {
    if (money <= 0) return 0;
    const precision = wholeShares ? 1 : 10_000;
    return Math.floor((money / funds[i].price) * precision + 1e-9) / precision;
  });

  if (wholeShares) {
    let left = budget - quantities.reduce((sum, quantity, i) => sum + quantity * funds[i].price, 0);
    // Le reste paie une part de plus au fonds le plus en retard, tant que c'est possible.
    for (;;) {
      const next = funds
        .map((fund, i) => ({ i, price: fund.price, missing: wanted[i] - quantities[i] * fund.price }))
        .filter(({ price, missing }) => missing > 0.01 && price <= left + 1e-9)
        .sort((a, b) => b.missing - a.missing)[0];
      if (!next) break;
      quantities[next.i] += 1;
      left -= next.price;
    }
  }

  const spent = cents(quantities.reduce((sum, quantity, i) => sum + quantity * funds[i].price, 0));
  return {
    orders: funds.map((fund, i) => {
      const cost = cents(quantities[i] * fund.price);
      return {
        ...fund,
        quantity: quantities[i],
        cost,
        share: held > 0 ? (fund.value / held) * 100 : 0,
        shareAfter: held + spent > 0 ? ((fund.value + cost) / (held + spent)) * 100 : 0,
      };
    }),
    spent,
    left: cents(budget - spent),
  };
}
