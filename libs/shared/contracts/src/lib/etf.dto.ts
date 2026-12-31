import { InstrumentAssetTypeDto } from './wealth-overview.dto';

export type EtfAllocationDto = 'Core' | 'Satellite' | 'Obligations' | 'Matières premières';

export interface EtfExposureBreakdownDto {
  geography: Record<string, number>;
  sector: Record<string, number>;
  currency: Record<string, number>;
}

export interface EtfDto {
  isin: string;
  ticker: string;
  name: string;
  issuer: string;
  index: string;
  /** Annual expense ratio in percent points, e.g. `0.15` for 0.15 %/yr — never a fraction. */
  ter: number;
  currency: string;
  repli: string;
  distrib: string;
  pea: boolean;
  alloc: EtfAllocationDto;
  /** Type chosen by the user, else deduced from the instrument. */
  assetType: InstrumentAssetTypeDto;
  /** Geography/sector/currency breakdown, cached from Yahoo. Absent until first computed. */
  exposure?: EtfExposureBreakdownDto;
  /** Dernière valeur liquidative saisie à la main ; absente pour un support coté. */
  valuation?: { date: string; price: number };
}

/** One Yahoo Finance candidate returned by `GET /etfs/lookup?query=…`. */
export interface EtfLookupResultDto {
  /** Full Yahoo symbol with its exchange suffix, e.g. `SXR8.DE`. */
  symbol:   string;
  name:     string;
  exchange: string;
  /** Yahoo quote type, e.g. `ETF`, `EQUITY`. */
  type:     string;
  currency: string | null;
  price:    number | null;
  /** Annual fee in percent when Yahoo discloses it — pre-fills the form, always worth checking against the KID. */
  ter:      number | null;
  /** Known by its ISIN only, with no quote: `symbol` is empty and the value is typed by hand. */
  unquoted?: boolean;
}

/**
 * User-supplied ETF for the catalog. The backend validates the symbol
 * against Yahoo Finance before accepting it; metadata Yahoo cannot provide
 * reliably (TER, index, distribution policy) is entered manually.
 */
export interface CreateEtfDto {
  /** 12-character ISIN, e.g. `IE00B4L5Y983`. */
  isin: string;
  /** Exchange ticker used for the Yahoo lookup, e.g. `IWDA`. */
  ticker: string;
  name: string;
  issuer?: string;
  index?: string;
  /** Annual fee in percent, e.g. `0.20` for 0.20 %. */
  ter: number;
  currency: string;
  repli?: string;
  distrib: string;
  pea: boolean;
  alloc: EtfAllocationDto;
  assetType?: InstrumentAssetTypeDto;
  /** Support sans cotation (FCPR, private equity…) : valeur liquidative saisie à la main. */
  manualPrice?: number;
  /** Date ISO de cette valeur ; aujourd'hui si absente. */
  manualPriceDate?: string;
}

/** `GET /etfs/:isin/price?date=…`: the last known price on that day, `null` when there is none. */
export interface EtfPriceDto {
  /** ISO day of this price: the day before for a week-end or a holiday. */
  date: string | null;
  price: number | null;
}

export interface EtfMetadataDto {
  ter: number | null;
  repli: string | null;
  distrib: string | null;
  issuer: string | null;
  size: number | null;
  inception: string | null;
}
