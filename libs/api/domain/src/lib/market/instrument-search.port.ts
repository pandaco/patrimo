/** Place de cotation, indépendamment de la façon dont chaque fournisseur la nomme. */
export type Market = 'paris' | 'amsterdam' | 'brussels' | 'lisbon' | 'xetra' | 'milan' | 'madrid' | 'swiss' | 'london';

export interface MarketListing {
  ticker: string;
  market: Market;
}

export interface InstrumentCandidate {
  /** Symbole chez le fournisseur de cours. */
  symbol: string;
  name: string;
  exchange: string;
  /** Nature donnée par le fournisseur, par exemple `ETF` ou `EQUITY`. */
  type: string;
}

export interface InstrumentDetail {
  currency: string | null;
  price: number | null;
  /** Frais annuels en %, rarement donnés. */
  ter: number | null;
}

/** Le fournisseur de cours, pour chercher un support. */
export interface InstrumentSearch {
  /** Par nom, code de cotation ou ISIN. Vide quand rien n'est trouvé. */
  search(query: string): Promise<InstrumentCandidate[]>;
  detail(symbol: string): Promise<InstrumentDetail>;
  /** Le symbole de ce fournisseur pour une cotation connue ailleurs. */
  symbolOf(listing: MarketListing): string;
}

export interface DirectoryEntry {
  name: string;
  /** Dans l'ordre de préférence. */
  listings: MarketListing[];
}

/** Un annuaire de titres, interrogé avec le seul code ISIN : rien d'autre ne lui est confié. */
export interface IsinDirectory {
  findByIsin(isin: string): Promise<DirectoryEntry | null>;
}

export const INSTRUMENT_SEARCH = 'INSTRUMENT_SEARCH';
export const ISIN_DIRECTORY = 'ISIN_DIRECTORY';
