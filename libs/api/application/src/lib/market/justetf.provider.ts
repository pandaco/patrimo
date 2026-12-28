import { Injectable, Logger } from '@nestjs/common';
import * as https from 'https';
import { elementsByTestId, textByTestId } from './html-by-test-id';
import { syntheticExposures } from './synthetic-exposures';

@Injectable()
export class JustEtfProvider {
  private readonly logger = new Logger(JustEtfProvider.name);

  async fetchExposure(isin: string): Promise<{ geography: Record<string, number>; sector: Record<string, number> }> {
    try {
      const html = await this.fetchUrl(`https://www.justetf.com/en/etf-profile.html?isin=${isin}`);
      const geography = this.parseBreakdown(html, 'countries');
      const sector = this.parseBreakdown(html, 'sectors');

      // Fallback for synthetic ETFs tracking major indices that hide their exposure
      if (Object.keys(geography).length === 0) {
        if (isin in syntheticExposures) {
          Object.assign(geography, syntheticExposures[isin]);
        }
      }

      return { geography, sector };
    } catch (err) {
      this.logger.error(`Failed to fetch JustETF exposure for ${isin}`, err);
      return { geography: {}, sector: {} };
    }
  }

  async fetchMetadata(isin: string): Promise<{ ter: number | null; repli: string | null; distrib: string | null; issuer: string | null; size: number | null; inception: string | null }> {
    try {
      const html = await this.fetchUrl(`https://www.justetf.com/en/etf-profile.html?isin=${isin}`);
      const terText = textByTestId(html, 'tl_etf-basics_value_ter');
      const ter = this.parsePct(terText) * 100; // parsePct returns a fraction, multiply by 100 to get percentage points. But wait, `0.14% p.a.` -> parsePct gives 0.0014 * 100 = 0.14. Perfect.

      const repliRaw = textByTestId(html, 'tl_etf-basics_value_replication-method').toLowerCase();
      let repli: string | null = null;
      if (repliRaw.includes('physical')) repli = 'Physique';
      if (repliRaw.includes('unfunded swap') || repliRaw.includes('synthetic')) repli = 'Synthétique';

      const distribRaw = textByTestId(html, 'tl_etf-basics_value_distribution-policy').toLowerCase();
      let distrib: string | null = null;
      if (distribRaw.includes('accumulating')) distrib = 'Capitalisant';
      if (distribRaw.includes('distributing')) distrib = 'Distribuant';

      const issuer = textByTestId(html, 'tl_etf-basics_value_fund-provider') || null;
      
      const inception = textByTestId(html, 'tl_etf-basics_value_launch-date') || null;
      
      const sizeText = textByTestId(html, 'etf-basics_row_fund-size');
      // SizeText looks like "Fund size EUR 351 m"
      let size: number | null = null;
      const sizeMatch = sizeText.match(/([\d,.]+)\s*m/);
      if (sizeMatch) {
        size = parseFloat(sizeMatch[1].replace(',', ''));
      }

      return {
        ter: ter > 0 ? ter : null,
        repli,
        distrib,
        issuer,
        size,
        inception
      };
    } catch (err) {
      this.logger.error(`Failed to fetch JustETF metadata for ${isin}`, err);
      return { ter: null, repli: null, distrib: null, issuer: null, size: null, inception: null };
    }
  }

  private parseBreakdown(html: string, kind: 'countries' | 'sectors'): Record<string, number> {
    const breakdown: Record<string, number> = {};
    for (const row of elementsByTestId(html, `etf-holdings_${kind}_row`)) {
      const name = textByTestId(row, `tl_etf-holdings_${kind}_value_name`);
      if (name && name.toLowerCase() !== 'other') {
        breakdown[name] = this.parsePct(textByTestId(row, `tl_etf-holdings_${kind}_value_percentage`));
      }
    }
    return breakdown;
  }

  private fetchUrl(url: string): Promise<string> {
    return new Promise((resolve, reject) => {
      https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' } }, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => resolve(data));
      }).on('error', reject);
    });
  }

  private parsePct(str: string): number {
    if (!str) return 0;
    const clean = str.replace('%', '').trim().replace(',', '.');
    const val = parseFloat(clean);
    return isNaN(val) ? 0 : val / 100;
  }
}
