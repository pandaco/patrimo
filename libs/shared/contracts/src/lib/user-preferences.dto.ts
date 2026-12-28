/** Key of the fonds euros among the funds of an account: it has no ISIN. */
export const EURO_FUND = 'euro-fund';

/** What one account should weigh among the accounts receiving new money, and how it is split inside. */
export interface AccountTargetDto {
  accountId: string;
  /** In %. The accounts of a split add up to 100. */
  share: number;
  /** ISIN, or `EURO_FUND`, to its share of the account in %. They add up to 100. */
  funds: Record<string, number>;
}

export interface AllocationTargetsDto {
  strategic: { stocks: number; bonds: number };
  tactic:    { core: number; satellite: number; bonds: number };
  /** Ticker to its share of every targeted fund, all accounts together. Derived from `accounts` when present. */
  etf:       Record<string, number>;
  /** Absent from a split saved before accounts had their own share. */
  accounts?: AccountTargetDto[];
}

export type UiMode = 'simple' | 'expert';

export interface UserPreferencesDto {
  riskProfile:       string;
  horizonYears:      number;
  monthlyTarget:     number;
  displayCurrency:   string;
  uiMode:            UiMode;
  onboardingDone:    boolean;
  /** ISIN of the catalog ETF used as the performance benchmark. */
  benchmarkIsin:     string;
  /** Reference Livret A rate (%/yr) the dashboard compares the portfolio against. */
  livretRatePct:     number;
  allocationTargets: AllocationTargetsDto | null;
  /** Operations that come back every month: `true` when they are prepared, `false` when the user said no. */
  regularOperations: Record<string, boolean>;
  /** Name of the user's primary savings goal (e.g., Apport Maison). */
  goalName:          string | null;
  /** Target amount for the user's primary savings goal. */
  goalTarget:        number | null;
}

export type UpdateUserPreferencesDto = Partial<UserPreferencesDto>;
