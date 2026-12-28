export type EtfAllocation = 'Core' | 'Satellite' | 'Obligations' | 'Matières premières';

export type EtfAssetType =
  | 'stocks'
  | 'bonds'
  | 'commodities'
  | 'euro-fund'
  | 'private-equity'
  | 'real-estate'
  | 'crypto';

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
  alloc: EtfAllocation;
  /** Type d'actif choisi par l'utilisateur ; absent tant qu'il est déduit du support. */
  assetType?: EtfAssetType | null;
  exposure?: {
    geography: Record<string, number>;
    sector: Record<string, number>;
    currency: Record<string, number>;
  };
  createdAt: Date;
  updatedAt: Date;
}

export type EtfSeed = Omit<Etf, 'createdAt' | 'updatedAt'>;
