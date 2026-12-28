import { AllocationTargetsDto } from '@patrimo/contracts';
import { Etf } from '@patrimo/data-access';

/** Les parts visées telles que l'API les attend : le détail par fonds commande, le reste s'en déduit. */
export function toAllocationTargets(
  shares: Readonly<Record<string, number>>,
  funds: readonly Pick<Etf, 'ticker' | 'alloc'>[],
  previous: AllocationTargetsDto | null,
): AllocationTargetsDto {
  const etf = Object.fromEntries(Object.entries(shares).filter(([, share]) => share > 0));
  const total = (accepts: (alloc: Etf['alloc'] | undefined) => boolean) => Object.entries(etf)
    .filter(([ticker]) => accepts(funds.find(fund => fund.ticker === ticker)?.alloc))
    .reduce((sum, [, share]) => sum + share, 0);
  const bonds = total(alloc => alloc === 'Obligations');
  const core = total(alloc => alloc === 'Core');
  return {
    strategic: { stocks: 100 - bonds, bonds },
    tactic: { core, satellite: 100 - bonds - core, bonds },
    etf,
    ...(previous?.envelope ? { envelope: previous.envelope } : {}),
  };
}
