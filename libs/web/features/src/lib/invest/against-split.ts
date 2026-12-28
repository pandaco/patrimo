import { AccountTargetDto, EURO_FUND } from '@patrimo/contracts';

export interface AgainstSplit {
  /** Clé de l'opération régulière. */
  key: string;
  accountId: string;
  isin: string;
  /** Part du fonds dans le compte, en %. */
  share: number;
  target: number;
  /** Le fonds le plus loin de sa part visée : c'est lui que cet argent n'atteint pas. */
  late: { isin: string; share: number; target: number } | null;
}

/** En deçà, l'écart vient des cours ou des parts entières. */
const NOTICEABLE_GAP = 2;

/** Achats mensuels d'un fonds déjà au-dessus de sa part : chaque mois, ils éloignent de la répartition choisie. */
export function purchasesAgainstSplit(
  purchases: readonly { key: string; accountId: string; isin: string | null }[],
  accounts: readonly { id: string; holdings: Readonly<Record<string, number>> }[],
  targets: readonly AccountTargetDto[],
): AgainstSplit[] {
  return purchases.flatMap(({ key, accountId, isin }): AgainstSplit[] => {
    const holdings = accounts.find(account => account.id === accountId)?.holdings;
    const funds = targets.find(target => target.accountId === accountId)?.funds;
    if (!isin || !holdings || !funds) return [];
    const isins = [...new Set([isin, ...Object.keys(funds)])];
    const total = isins.reduce((sum, item) => sum + (holdings[item] ?? 0), 0);
    if (total <= 0) return [];
    const parts = isins.map(item => ({ isin: item, share: (holdings[item] ?? 0) / total * 100, target: funds[item] ?? 0 }));
    const [own, ...others] = parts;
    if (own.share - own.target <= NOTICEABLE_GAP) return [];
    const late = others.filter(part => part.isin !== EURO_FUND).sort((a, b) => (b.target - b.share) - (a.target - a.share))[0];
    return [{ key, accountId, ...own, late: late && late.target > late.share ? late : null }];
  });
}
