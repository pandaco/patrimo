import { Injectable, Logger } from '@nestjs/common';

/** Places de cotation reprises chez Yahoo : code Bloomberg → suffixe du symbole. */
const YAHOO_SUFFIXES: Record<string, string> = {
  FP: '.PA', NA: '.AS', BB: '.BR', PL: '.LS', GY: '.DE', IM: '.MI', SM: '.MC', SW: '.SW', LN: '.L',
};

export interface FigiFund {
  name: string;
  /** Symboles Yahoo probables, dans l'ordre de préférence. Leur cours reste à vérifier. */
  symbols: string[];
}

/**
 * Nom et codes de cotation d'un ISIN d'après OpenFIGI, l'annuaire public et gratuit de Bloomberg.
 * Sert quand Yahoo ne reconnaît pas le code. Seul l'ISIN lui est envoyé, sans clé
 * (25 demandes par minute). https://www.openfigi.com/api/documentation
 */
@Injectable()
export class OpenFigiProvider {
  private readonly logger = new Logger(OpenFigiProvider.name);

  async findByIsin(isin: string): Promise<FigiFund | null> {
    try {
      const response = await fetch('https://api.openfigi.com/v3/mapping', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify([{ idType: 'ID_ISIN', idValue: isin }]),
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const [job] = (await response.json()) as { data?: { name?: string | null; ticker?: string | null; exchCode?: string | null }[] }[];
      const listings = job?.data ?? [];
      const name = listings.find(listing => listing.name)?.name;
      if (!name) return null;
      const symbols = Object.entries(YAHOO_SUFFIXES).flatMap(([exchange, suffix]) => listings
        .filter(listing => listing.exchCode === exchange && /^[A-Z0-9-]+$/.test(listing.ticker ?? ''))
        .map(listing => `${listing.ticker}${suffix}`));
      return { name, symbols: [...new Set(symbols)] };
    } catch (err) {
      this.logger.warn(`OpenFIGI lookup failed for ${isin}: ${(err as Error).message}`);
      return null;
    }
  }
}
