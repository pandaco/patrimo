import { AccountTargetDto, AllocationTargetsDto, EURO_FUND } from '@patrimo/contracts';
import { Etf } from '@patrimo/data-access';

/** Des parts entières qui font 100 %, au plus près des valeurs données. Vide si rien n'est détenu. */
export function roundShares(values: Readonly<Record<string, number>>): Record<string, number> {
  const entries = Object.entries(values).filter(([, value]) => value > 0);
  const total = entries.reduce((sum, [, value]) => sum + value, 0);
  const exact = entries.map(([key, value]) => ({ key, share: (value / total) * 100 }));
  const shares = Object.fromEntries(exact.map(({ key, share }) => [key, Math.floor(share)]));
  let missing = 100 - Object.values(shares).reduce((sum, share) => sum + share, 0);
  for (const { key } of [...exact].sort((a, b) => b.share % 1 - a.share % 1)) {
    if (total === 0 || missing-- <= 0) break;
    shares[key] += 1;
  }
  return Object.fromEntries(Object.entries(shares).filter(([, share]) => share > 0));
}

export const totalOf = (shares: Readonly<Record<string, number>>): number =>
  Object.values(shares).reduce((sum, share) => sum + (share || 0), 0);

export const isComplete = (shares: Readonly<Record<string, number>>): boolean => Math.abs(totalOf(shares) - 100) < 0.01;

/**
 * Change une part. Avec deux lignes seulement, l'autre se complète toute seule :
 * taper 30 % d'un côté met 70 % de l'autre.
 */
export function withShare(shares: Readonly<Record<string, number>>, key: string, share: number | null): Record<string, number> {
  const next = { ...shares, [key]: Math.min(100, Math.max(0, share ?? 0)) };
  const others = Object.keys(next).filter(other => other !== key);
  return others.length === 1 ? { ...next, [others[0]]: Math.round((100 - next[key]) * 100) / 100 } : next;
}

/** La répartition telle que l'API la garde. Le détail par compte commande, le reste s'en déduit. */
export function toAllocationTargets(
  accounts: readonly AccountTargetDto[],
  funds: readonly Pick<Etf, 'isin' | 'ticker' | 'alloc'>[],
): AllocationTargetsDto {
  const known = new Map(funds.map(fund => [fund.isin, fund]));
  const weights: Record<string, number> = {};
  for (const account of accounts) {
    for (const [isin, share] of Object.entries(account.funds)) {
      const ticker = isin === EURO_FUND ? null : known.get(isin)?.ticker;
      if (ticker && share > 0) weights[ticker] = (weights[ticker] ?? 0) + account.share * share;
    }
  }
  const sum = totalOf(weights);
  const etf = Object.fromEntries(Object.entries(weights).map(([ticker, weight]) => [ticker, Math.round((weight / sum) * 10_000) / 100]));
  const shareOf = (alloc: Etf['alloc']) => Object.entries(etf)
    .filter(([ticker]) => funds.find(fund => fund.ticker === ticker)?.alloc === alloc)
    .reduce((total, [, share]) => total + share, 0);
  const bonds = shareOf('Obligations');
  const core = shareOf('Core');
  return {
    strategic: { stocks: 100 - bonds, bonds },
    tactic: { core, satellite: 100 - bonds - core, bonds },
    etf,
    accounts: accounts.map(account => ({
      ...account, funds: Object.fromEntries(Object.entries(account.funds).filter(([, share]) => share > 0)),
    })),
  };
}

/**
 * La répartition enregistrée, compte par compte. Une répartition d'avant, par fonds seulement,
 * est celle du compte où ces fonds s'achètent. Un compte supprimé depuis est ignoré.
 */
export function savedAccountTargets(
  targets: AllocationTargetsDto | null,
  accountIds: readonly string[],
  funds: readonly Pick<Etf, 'isin' | 'ticker'>[],
  purchaseAccountId: string | null,
): AccountTargetDto[] {
  if (targets?.accounts) return targets.accounts.filter(account => account.share > 0 && accountIds.includes(account.accountId));
  const byIsin = Object.fromEntries(funds
    .filter(fund => (targets?.etf[fund.ticker] ?? 0) > 0)
    .map(fund => [fund.isin, targets?.etf[fund.ticker] ?? 0]));
  return purchaseAccountId && Object.keys(byIsin).length > 0
    ? [{ accountId: purchaseAccountId, share: 100, funds: byIsin }]
    : [];
}
