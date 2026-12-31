import { Injectable, Logger } from '@nestjs/common';
import type { DirectoryEntry, IsinDirectory, Market } from '@patrimo/api-domain';

/** Codes de place Bloomberg repris, dans l'ordre de préférence. */
const MARKETS: Record<string, Market> = {
  FP: 'paris', NA: 'amsterdam', BB: 'brussels', PL: 'lisbon', GY: 'xetra', IM: 'milan', SM: 'madrid', SW: 'swiss', LN: 'london',
};

interface FigiListing {
  name?: string | null;
  ticker?: string | null;
  exchCode?: string | null;
}

/**
 * OpenFIGI, l'annuaire public et gratuit de Bloomberg. La demande ne contient que l'ISIN,
 * sans clé ni compte (25 demandes par minute). https://www.openfigi.com/api/documentation
 */
@Injectable()
export class OpenFigiIsinDirectory implements IsinDirectory {
  private readonly logger = new Logger(OpenFigiIsinDirectory.name);

  async findByIsin(isin: string): Promise<DirectoryEntry | null> {
    try {
      const response = await fetch('https://api.openfigi.com/v3/mapping', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify([{ idType: 'ID_ISIN', idValue: isin }]),
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const [job] = (await response.json()) as { data?: FigiListing[] }[];
      const found = job?.data ?? [];
      const name = found.find(listing => listing.name)?.name;
      if (!name) return null;
      const listings = Object.entries(MARKETS).flatMap(([code, market]) => found
        .filter(listing => listing.exchCode === code && /^[A-Z0-9-]+$/.test(listing.ticker ?? ''))
        .map(listing => ({ ticker: listing.ticker as string, market })));
      return { name, listings };
    } catch (err) {
      this.logger.warn(`OpenFIGI lookup failed for ${isin}: ${(err as Error).message}`);
      return null;
    }
  }
}
