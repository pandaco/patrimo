import { Injectable, Logger } from '@nestjs/common';
import type { InstrumentCandidate, InstrumentDetail, InstrumentSearch, Market, MarketListing } from '@patrimo/api-domain';
import YahooFinance from 'yahoo-finance2';

const yahooFinance = new YahooFinance({ suppressNotices: ['yahooSurvey'] });

const SUFFIXES: Record<Market, string> = {
  paris: '.PA', amsterdam: '.AS', brussels: '.BR', lisbon: '.LS', xetra: '.DE', milan: '.MI', madrid: '.MC', swiss: '.SW', london: '.L',
};

function pickNumber(record: unknown, key: string): number | null {
  if (typeof record !== 'object' || record === null) return null;
  const value = (record as Record<string, unknown>)[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** La recherche de supports chez Yahoo Finance. */
@Injectable()
export class YahooInstrumentSearch implements InstrumentSearch {
  private readonly logger = new Logger(YahooInstrumentSearch.name);

  symbolOf({ ticker, market }: MarketListing): string {
    return `${ticker}${SUFFIXES[market]}`;
  }

  /**
   * Currency, last price and — when Yahoo discloses it — the fund's expense
   * ratio (TER) for a search candidate. US-listed funds usually expose the
   * ratio, European UCITS only sometimes; `ter` is in percent (0.07 = 0.07 %).
   * No cache: lookup-time only.
   */
  async detail(symbol: string): Promise<InstrumentDetail> {
    try {
      const summary = await yahooFinance.quoteSummary(symbol, { modules: ['price', 'fundProfile'] }) as Record<string, unknown>;
      const fundProfile = summary?.['fundProfile'] as Record<string, unknown> | undefined;
      const feesExpensesInvestment = fundProfile?.['feesExpensesInvestment'] as Record<string, unknown> | undefined;
      const ratio = pickNumber(feesExpensesInvestment, 'annualReportExpenseRatio');
      const price = summary?.['price'] as Record<string, unknown> | undefined;
      return {
        currency: typeof price?.['currency'] === 'string' ? price['currency'] : null,
        price:    pickNumber(price, 'regularMarketPrice'),
        ter:      ratio !== null ? Number((ratio * 100).toFixed(2)) : null,
      };
    } catch {
      // quoteSummary is rejected for some symbols where a plain quote works —
      // degrade to price + currency without the expense ratio.
      try {
        const response = await yahooFinance.quote(symbol);
        const quote = Array.isArray(response) ? response[0] : response;
        const record = quote as Record<string, unknown>;
        return {
          currency: typeof record['currency'] === 'string' ? record['currency'] : null,
          price:    pickNumber(quote, 'regularMarketPrice'),
          ter:      null,
        };
      } catch {
        return { currency: null, price: null, ter: null };
      }
    }
  }

  /**
   * Free-text symbol search — Yahoo accepts an ISIN, a ticker or a fund name
   * and returns scored candidates. Empty array on failure.
   */
  async search(query: string): Promise<InstrumentCandidate[]> {
    try {
      const response = await yahooFinance.search(query, { quotesCount: 8, newsCount: 0 });
      const quotes = Array.isArray(response?.quotes) ? response.quotes : [];
      const out: InstrumentCandidate[] = [];
      for (const q of quotes) {
        const record = q as Record<string, unknown>;
        const symbol = typeof record['symbol'] === 'string' ? record['symbol'] : null;
        if (!symbol) continue;
        const name = (record['longname'] ?? record['shortname']) as string | undefined;
        out.push({
          symbol,
          name:     name ?? symbol,
          exchange: typeof record['exchDisp'] === 'string' ? record['exchDisp'] : '',
          type:     typeof record['quoteType'] === 'string' ? record['quoteType'] : '',
        });
      }
      return out;
    } catch (err) {
      this.logger.warn(`Yahoo Finance search failed for "${query}": ${(err as Error).message}`);
      return [];
    }
  }
}
