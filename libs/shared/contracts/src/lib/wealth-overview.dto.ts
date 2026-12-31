import { PerformancePeriod } from './performance.dto';

/** Nature of what is held, whatever the account it sits in. */
export const ASSET_TYPES = [
  'stocks',
  'bonds',
  'commodities',
  'euro-fund',
  'private-equity',
  'savings',
  'cash',
  'real-estate',
  'crypto',
] as const;

export type AssetTypeDto = (typeof ASSET_TYPES)[number];

/** Types a listed or manually valued instrument can take (`cash` and `savings` are balances). */
export const INSTRUMENT_ASSET_TYPES = [
  'stocks',
  'bonds',
  'commodities',
  'euro-fund',
  'private-equity',
  'real-estate',
  'crypto',
] as const;

export type InstrumentAssetTypeDto = (typeof INSTRUMENT_ASSET_TYPES)[number];

/**
 * One thing held in one account: an instrument, its uninvested cash, or a balance.
 * Lines add up: any grouping (by type, by account, total) is the sum of its lines.
 */
export interface WealthLineDto {
  /** `<envelopeId>:<isin>`, or `<envelopeId>:<assetType>` for a balance. */
  id: string;
  envelopeId: string;
  /** `null` for a balance (cash, euro fund, savings, declared value). */
  isin: string | null;
  label: string;
  assetType: AssetTypeDto;
  /**
   * Only for a fund priced by hand whose known prices miss the bounds of the period: the dates
   * really used. `opening: null` means no price yet, so the purchase price stands for it.
   */
  priceDates?: { opening?: string | null; closing?: string };
  /** Value today, in EUR. 0 for a line sold during the period. */
  value: number;
  /**
   * Value on the first label. What was paid in over the period is what is left once this and
   * the gain are taken off today's value, so the three always add up to the total.
   */
  openingValue: number;
  /** Gain over the period excluding contributions. `null` when there is no history to measure. */
  gain: number | null;
  /**
   * Money placed in the line at each label: opening value + net contributions so far.
   * Its average is what the percentage is measured on, so money that arrived late counts
   * for the days it worked. Empty for uninvested cash and for a line without history.
   */
  capital: number[];
  /** Unrealised gain since purchase. `null` for a balance. */
  unrealisedGain: number | null;
  /** Cumulative gain at each label of the overview, ending on `gain`. Empty without history. */
  series: number[];
}

export interface WealthOverviewDto {
  period: PerformancePeriod;
  /**
   * Dates shared by every line's `series`, the current one last. ISO days, except over 1D, 3D and
   * 1W when prices are known during the day: the opening day, then local minutes (`YYYY-MM-DDTHH:mm`).
   */
  labels: string[];
  lines: WealthLineDto[];
}
