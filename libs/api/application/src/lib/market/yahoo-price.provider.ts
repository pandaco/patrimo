import { Injectable, Logger } from '@nestjs/common';
import YahooFinance from 'yahoo-finance2';
import { Quote } from './price-cache.service';

const yahooFinance = new YahooFinance({ suppressNotices: ['yahooSurvey'] });

function pickNumber(record: unknown, key: string): number | null {
  if (typeof record !== 'object' || record === null) return null;
  const value = (record as Record<string, unknown>)[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export type IntradayInterval = '5m' | '15m' | '30m';

export interface IntradayPoint {
  /** Instant ISO. */
  time:  string;
  close: number;
}

export interface HistoricalPoint {
  /** ISO `YYYY-MM-DD`. */
  date:  string;
  close: number;
}

@Injectable()
export class YahooPriceProvider {
  private readonly logger = new Logger(YahooPriceProvider.name);

  async fetch(symbol: string): Promise<Quote> {
    try {
      const response = await yahooFinance.quote(symbol);
      const quote = Array.isArray(response) ? response[0] : response;
      return {
        price:     pickNumber(quote, 'regularMarketPrice'),
        prevClose: pickNumber(quote, 'regularMarketPreviousClose'),
      };
    } catch (err) {
      this.logger.warn(`Yahoo Finance lookup failed for ${symbol}: ${(err as Error).message}`);
      return { price: null, prevClose: null };
    }
  }

  async fetchMetadata(symbol: string): Promise<Record<string, unknown> | null> {
    try {
      const response = await yahooFinance.quoteSummary(symbol, {
        modules: ['assetProfile', 'fundProfile', 'summaryDetail', 'calendarEvents', 'topHoldings'],
      });
      return response;
    } catch (err) {
      this.logger.warn(`Yahoo Finance metadata failed for ${symbol}: ${(err as Error).message}`);
      return null;
    }
  }

  /** Cours dans la journée, du plus ancien au plus récent. `time` est le début de l'intervalle. */
  async fetchIntraday(symbol: string, days: number, interval: IntradayInterval): Promise<IntradayPoint[]> {
    try {
      const now = new Date();
      const chart = await yahooFinance.chart(symbol, {
        period1: new Date(now.getTime() - days * 24 * 60 * 60 * 1000),
        period2: now,
        interval,
        includePrePost: false,
      });
      return (chart?.quotes ?? []).flatMap(({ date, close }) =>
        typeof close === 'number' && Number.isFinite(close) ? [{ time: date.toISOString(), close }] : []);
    } catch (err) {
      this.logger.warn(`Yahoo Finance intraday failed for ${symbol}: ${(err as Error).message}`);
      return [];
    }
  }

  /**
   * Daily close history over the last `days` days, oldest first. Empty array
   * on lookup failure so the caller can choose to degrade gracefully.
   */
  async fetchHistorical(symbol: string, days: number, interval: '1d' | '1wk' = '1d'): Promise<HistoricalPoint[]> {
    try {
      const now = new Date();
      const since = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
      const chart = await yahooFinance.chart(symbol, {
        period1:  since,
        period2:  now,
        interval,
      });
      const quotes = Array.isArray(chart?.quotes) ? chart.quotes : [];
      const out: HistoricalPoint[] = [];
      for (const q of quotes) {
        const close = typeof q?.close === 'number' && Number.isFinite(q.close) ? q.close : null;
        const date  = q?.date instanceof Date ? q.date : null;
        if (close === null || date === null) continue;
        out.push({ date: date.toISOString().slice(0, 10), close });
      }
      return out;
    } catch (err) {
      this.logger.warn(`Yahoo Finance history failed for ${symbol}: ${(err as Error).message}`);
      return [];
    }
  }
}
