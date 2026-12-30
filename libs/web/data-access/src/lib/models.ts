import { InstrumentAssetTypeDto, PaymentOriginDto } from '@patrimo/contracts';

export interface User {
  firstName: string;
  lastName: string;
  initials: string;
  riskProfile: string;
  horizonYears: number;
  monthlyTarget: number;
  displayCurrency: string;
}

export interface Envelope {
  id: string;
  code: string;
  glyph: string;
  label: string;
  broker: string;
  value: number;
  invested: number;
  cash: number;
  contributed: number;
  openedAt: string;
  plafond: number | null;
  declaredContributions?: number | null;
  declaredValue?: number | null;
  fiscalBasis?: number | null;
  fiscalBasisDate?: string | null;
  /** Jour ISO de la dernière modification du compte. */
  updatedOn?: string;
}

export interface EtfExposureBreakdown {
  geography: Record<string, number>;
  sector: Record<string, number>;
  currency: Record<string, number>;
}

export interface Etf {
  isin: string;
  ticker: string;
  name: string;
  issuer: string;
  index: string;
  ter: number;
  currency: string;
  repli: string;
  distrib: string;
  pea: boolean;
  alloc: 'Core' | 'Satellite' | 'Obligations' | 'Matières premières';
  assetType: InstrumentAssetTypeDto;
  /** Dernière valeur saisie à la main ; absente pour un support coté. */
  valuation?: { date: string; price: number };
  /** Geography/sector/currency breakdown, cached from Yahoo. Absent until first computed. */
  exposure?: EtfExposureBreakdown;
  qty: number;
  pru: number;
  price: number;
  prev: number;
  perf1y: number;
  perfYtd: number;
}

export type TransactionType = 'BUY' | 'SELL' | 'DEPOSIT' | 'WITHDRAWAL' | 'DIVIDEND' | 'INTEREST';

export type PaymentOrigin = PaymentOriginDto;

export interface Transaction {
  id: string;
  date: string;
  type: TransactionType;
  envelope: string;
  etf: string | null;
  qty: number;
  price: number | null;
  fees: number;
  /** Taxes withheld (PFU, social levies) — separate from broker fees. */
  taxes: number;
  amount: number;
  /** Set on both legs of an inter-envelope transfer; null otherwise. */
  transferId: string | null;
  /** Épargne salariale : origine du versement et jour de disponibilité. */
  origin?: PaymentOrigin | null;
  availableOn?: string | null;
}

export interface TransactionLabel {
  label: string;
  sym: string;
  dir: '+' | '−';
}
