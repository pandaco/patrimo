/** Valeur liquidative saisie à la main, pour un support sans cotation (FCPR, SCPI…). */
export interface InstrumentValuation {
  /** ISO date (YYYY-MM-DD). */
  date: string;
  price: number;
}

export interface InstrumentValuationRepository {
  /** Triées de la plus ancienne à la plus récente. */
  findByIsin(isin: string): Promise<InstrumentValuation[]>;
  /** Une seule valeur par jour : la dernière saisie remplace. */
  save(isin: string, valuation: InstrumentValuation): Promise<void>;
}

export const INSTRUMENT_VALUATION_REPOSITORY = 'INSTRUMENT_VALUATION_REPOSITORY';
