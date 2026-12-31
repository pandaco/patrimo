import { Inject, Injectable } from '@nestjs/common';
import type { InstrumentCandidate, InstrumentSearch, IsinDirectory } from '@patrimo/api-domain';
import { EtfLookupResultDto } from '@patrimo/contracts';
import { INSTRUMENT_SEARCH, ISIN_DIRECTORY } from '@patrimo/infrastructure';

const ISIN = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;
const MAXIMUM_RESULTS = 8;
/** Places essayées chez le fournisseur de cours pour un code qu'il ne reconnaît pas. */
const MAXIMUM_LISTINGS = 4;

const isFund = ({ type }: InstrumentCandidate) => type === 'ETF' || type === 'FUND';

/** Trouver un support à ajouter : chez le fournisseur de cours, puis par l'annuaire pour un ISIN qu'il ignore. */
@Injectable()
export class InstrumentLookupService {
  constructor(
    @Inject(INSTRUMENT_SEARCH) private readonly quotes: InstrumentSearch,
    @Inject(ISIN_DIRECTORY)    private readonly directory: IsinDirectory,
  ) {}

  async lookup(query: string): Promise<EtfLookupResultDto[]> {
    const candidates = await this.quotes.search(query);
    const isin = query.toUpperCase();
    if (candidates.length === 0) return ISIN.test(isin) ? this.fromDirectory(isin) : [];
    // Les fonds d'abord ; pour un code français, la cotation de Paris devant.
    const paris = (candidate: InstrumentCandidate) => Number(isin.startsWith('FR') && ISIN.test(isin) && candidate.symbol.endsWith('.PA'));
    const ranked = [...candidates]
      .sort((a, b) => Number(isFund(b)) - Number(isFund(a)) || paris(b) - paris(a))
      .slice(0, MAXIMUM_RESULTS);
    return this.detailed(ranked);
  }

  private async fromDirectory(isin: string): Promise<EtfLookupResultDto[]> {
    const entry = await this.directory.findByIsin(isin);
    if (!entry) return [];
    const results = await this.detailed(entry.listings.slice(0, MAXIMUM_LISTINGS)
      .map(listing => ({ symbol: this.quotes.symbolOf(listing), name: entry.name, exchange: '', type: '' })));
    // Seule une cotation dont le cours est connu permet de suivre le fonds tout seul.
    const quoted = results.filter(result => result.price !== null);
    return quoted.length > 0 ? quoted
      : [{ symbol: '', name: entry.name, exchange: '', type: '', currency: null, price: null, ter: null, unquoted: true }];
  }

  private detailed(candidates: InstrumentCandidate[]): Promise<EtfLookupResultDto[]> {
    return Promise.all(candidates.map(async candidate => ({ ...candidate, ...(await this.quotes.detail(candidate.symbol)) })));
  }
}
