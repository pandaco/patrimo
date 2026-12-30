import { Inject, Injectable } from '@nestjs/common';
import type { InstrumentValuationRepository } from '@patrimo/api-domain';
import { INSTRUMENT_VALUATION_REPOSITORY } from '@patrimo/infrastructure';
import { PriceCacheService, Quote } from './price-cache.service';
import { HistoricalPoint, IntradayInterval, IntradayPoint, SymbolCandidate, YahooPriceProvider } from './yahoo-price.provider';
import { toYahooHistorySymbol, toYahooSymbol } from './yahoo-symbol';

import { JustEtfProvider } from './justetf.provider';
import { OpenFigiProvider } from './openfigi.provider';

export interface SymbolSearchResult extends SymbolCandidate {
  currency: string | null;
  price:    number | null;
  /** Expense ratio in percent when Yahoo discloses it (mostly US-listed funds). */
  ter:      number | null;
  /** Fonds reconnu par son ISIN mais sans cours chez Yahoo : sa valeur se saisit à la main. */
  unquoted?: boolean;
}

const ISIN = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;
/** Places essayées chez Yahoo pour un code qu'il ne reconnaît pas. */
const MAXIMUM_LISTINGS = 4;

/** Assez court pour suivre la séance, assez long pour ne pas solliciter Yahoo à chaque clic. */
const INTRADAY_TTL_SECONDS = 5 * 60;

@Injectable()
export class PriceService {
  constructor(
    private readonly cache:    PriceCacheService,
    private readonly provider: YahooPriceProvider,
    private readonly justEtf:  JustEtfProvider,
    private readonly openFigi: OpenFigiProvider,
    @Inject(INSTRUMENT_VALUATION_REPOSITORY) private readonly valuations: InstrumentValuationRepository,
  ) {}

  /** Cours d'un support valorisé à la main, ou `null` s'il est coté. Sans variation du jour. */
  private async manualQuote(isin: string): Promise<Quote | null> {
    const last = (await this.valuations.findByIsin(isin)).at(-1);
    return last ? { price: last.price, prevClose: last.price } : null;
  }

  async saveValuation(isin: string, date: string, price: number): Promise<void> {
    await this.valuations.save(isin, { date, price });
  }

  async getValuations(isin: string) {
    return this.valuations.findByIsin(isin);
  }

  async getQuote(isin: string, ticker: string): Promise<Quote> {
    const manual = await this.manualQuote(isin);
    if (manual) return manual;
    const symbol = toYahooSymbol(isin, ticker);
    const hit   = await this.cache.getQuote(symbol);
    const quote = hit ?? await this.refresh(symbol);
    if (quote.price !== null) return quote;

    // Live quote unavailable (Yahoo unreachable, after-hours, illiquid line).
    // Fall back to the most recent historical close — which is cached 24 h and
    // survives a quote outage — so position value and PnL don't silently
    // collapse to zero (value == cost → "plus-value latente" stuck at 0).
    const history = await this.getHistorical(isin, ticker, 7);
    if (history.length > 0) {
      const lastClose = history[history.length - 1].close;
      const prevClose = history.length > 1 ? history[history.length - 2].close : quote.prevClose;
      return { price: lastClose, prevClose };
    }
    return quote;
  }

  /** Bypass the cache, fetch a fresh quote from Yahoo and overwrite the cached entry. */
  async refreshQuote(isin: string, ticker: string): Promise<Quote> {
    return (await this.manualQuote(isin)) ?? this.refresh(toYahooSymbol(isin, ticker));
  }

  async getMetadata(isin: string, ticker: string): Promise<Record<string, unknown> | null> {
    const symbol = toYahooSymbol(isin, ticker);
    const key = `meta:v2:${symbol}`;
    const hit = await this.cache.get<Record<string, unknown>>(key);
    if (hit) return hit;

    const fresh = await this.provider.fetchMetadata(symbol);
    if (fresh) await this.cache.set(key, fresh, 86400 * 7); // 1 week
    return fresh;
  }

  async getEtfExposure(isin: string): Promise<{ geography: Record<string, number>; sector: Record<string, number> }> {
    const key = `justetf:${isin}`;
    const cached = await this.cache.get<{ geography: Record<string, number>; sector: Record<string, number> }>(key);
    if (cached) return cached;

    const fresh = await this.justEtf.fetchExposure(isin);
    // Cache for 7 days
    await this.cache.set(key, fresh, 7 * 24 * 60 * 60);
    return fresh;
  }

  async getEtfMetadata(isin: string): Promise<Record<string, unknown> | null> {
    const key = `justetf-meta:${isin}`;
    const cached = await this.cache.get<Record<string, unknown>>(key);
    if (cached) return cached;

    const fresh = await this.justEtf.fetchMetadata(isin);
    // Cache for 7 days
    await this.cache.set(key, fresh, 7 * 24 * 60 * 60);
    return fresh;
  }

  /** Close history for the last `days` days. Cached in Redis 24 h. */
  async getHistorical(isin: string, ticker: string, days: number, interval: '1d' | '1wk' = '1d'): Promise<HistoricalPoint[]> {
    // Toutes les valeurs saisies, même antérieures à la fenêtre : les séries
    // reportent la dernière connue.
    const manual = await this.valuations.findByIsin(isin);
    if (manual.length > 0) return manual.map(({ date, price }) => ({ date, close: price }));
    const symbol = toYahooHistorySymbol(isin, ticker);
    const hit = await this.cache.getHistory(symbol, days, interval);
    if (hit) return hit;
    const fresh = await this.provider.fetchHistorical(symbol, days, interval);
    if (fresh.length > 0) await this.cache.setHistory(symbol, days, fresh, interval);
    return fresh;
  }

  /** Cours dans la journée ; vide pour un fonds valorisé à la main ou sans cotation. */
  async getIntraday(isin: string, ticker: string, days: number, interval: IntradayInterval): Promise<IntradayPoint[]> {
    if ((await this.valuations.findByIsin(isin)).length > 0) return [];
    const symbol = toYahooSymbol(isin, ticker);
    // Le préfixe `history:` fait vider ces cours avec les autres.
    const key = `history:${symbol}:${days}:${interval}`;
    const hit = await this.cache.get<IntradayPoint[]>(key);
    if (hit) return hit;
    const fresh = await this.provider.fetchIntraday(symbol, days, interval);
    await this.cache.set(key, fresh, INTRADAY_TTL_SECONDS);
    // Le cours du moment termine la courbe : plus vieux qu'elle, il la ferait revenir en arrière.
    if (fresh.length > 0) await this.refresh(symbol);
    return fresh;
  }

  /**
   * Free-text search (ISIN, ticker or name) for the add-ETF flow. ETFs are
   * ranked first, the top candidates are enriched with currency + last price
   * via parallel quotes. Uncached — this is a punctual, user-driven lookup.
   */
  async searchSymbols(query: string): Promise<SymbolSearchResult[]> {
    const candidates = await this.provider.searchSymbols(query);
    const isin = query.trim().toUpperCase();
    if (candidates.length === 0 && ISIN.test(isin)) return this.searchByIsin(isin);
    const isFrenchIsin = /^FR[A-Z0-9]{10}$/i.test(query.trim());
    const ranked = [...candidates]
      .sort((a, b) => {
        const aFund = a.type === 'ETF' || a.type === 'FUND' ? 1 : 0;
        const bFund = b.type === 'ETF' || b.type === 'FUND' ? 1 : 0;
        if (bFund !== aFund) return bFund - aFund;
        if (isFrenchIsin) {
          const aPa = a.symbol.endsWith('.PA') ? 1 : 0;
          const bPa = b.symbol.endsWith('.PA') ? 1 : 0;
          return bPa - aPa;
        }
        return 0;
      })
      .slice(0, 8);

    return Promise.all(
      ranked.map(async candidate => ({
        ...candidate,
        ...(await this.provider.fetchSearchDetail(candidate.symbol)),
      })),
    );
  }

  private async searchByIsin(isin: string): Promise<SymbolSearchResult[]> {
    const fund = await this.openFigi.findByIsin(isin);
    if (!fund) return [];
    const listings = await Promise.all(fund.symbols.slice(0, MAXIMUM_LISTINGS).map(async symbol => ({
      symbol, name: fund.name, exchange: '', type: '',
      ...(await this.provider.fetchSearchDetail(symbol)),
    })));
    // Seule une place dont Yahoo donne le cours permet de suivre le fonds tout seul.
    const quoted = listings.filter(listing => listing.price !== null);
    return quoted.length > 0 ? quoted
      : [{ symbol: '', name: fund.name, exchange: '', type: '', currency: null, price: null, ter: null, unquoted: true }];
  }

  private async refresh(symbol: string): Promise<Quote> {
    const fresh = await this.provider.fetch(symbol);
    await this.cache.setQuote(symbol, fresh);
    return fresh;
  }

  async clearCache(scope?: string): Promise<void> {
    if (!scope || scope === 'all') {
      await this.cache.clearAll();
    } else if (scope === 'market') {
      await this.cache.clearPrefix('price:');
      await this.cache.clearPrefix('history:');
      await this.cache.clearPrefix('meta:');
    } else if (scope === 'exposure') {
      await this.cache.clearPrefix('justetf:');
      await this.cache.clearPrefix('justetf-meta:');
    }
  }
}
