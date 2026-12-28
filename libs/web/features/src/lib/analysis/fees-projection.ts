export interface FeeHolding {
  /** Current value of the position, in euros. */
  value: number;
  /** Total Expense Ratio, in % per year. */
  ter: number;
}

export interface FeeProjectionSettings {
  /** What is put aside every month and invested at the portfolio's average TER. */
  monthlyContribution: number;
  /** Gross yearly return before fees, in %. */
  annualReturnPct: number;
  years: number;
}

export interface FeeProjection {
  /** What the current holdings cost in management fees over one year. */
  annualCostToday: number;
  /** Management fees paid over the whole horizon. */
  totalFees: number;
  finalWithFees: number;
  finalWithoutFees: number;
  /** What the fees cost in the end, growth they prevented included. */
  lostGrowth: number;
}

const round = (n: number): number => Number(n.toFixed(2));

/**
 * What management fees cost over a long horizon. Month by month, the fees are
 * taken on the balance and the contributions follow the average TER of today's
 * portfolio. The return is an assumption the caller picks, not a forecast.
 */
export function projectFees(holdings: readonly FeeHolding[], settings: FeeProjectionSettings): FeeProjection {
  const start = holdings.reduce((sum, holding) => sum + holding.value, 0);
  const annualCostToday = holdings.reduce((sum, holding) => sum + (holding.value * holding.ter) / 100, 0);
  const averageTerPct = start > 0 ? (annualCostToday / start) * 100 : 0;

  const monthlyReturn = settings.annualReturnPct / 100 / 12;
  const monthlyFee = averageTerPct / 100 / 12;

  let withFees = start;
  let withoutFees = start;
  let totalFees = 0;
  for (let month = 0; month < settings.years * 12; month++) {
    const base = withFees + settings.monthlyContribution;
    totalFees += base * monthlyFee;
    withFees = base * (1 + monthlyReturn - monthlyFee);
    withoutFees = (withoutFees + settings.monthlyContribution) * (1 + monthlyReturn);
  }

  return {
    annualCostToday: round(annualCostToday),
    totalFees: round(totalFees),
    finalWithFees: round(withFees),
    finalWithoutFees: round(withoutFees),
    lostGrowth: round(withoutFees - withFees),
  };
}
