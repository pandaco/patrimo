/**
 * Projects the annual interest of French regulated savings accounts from their
 * balance. Rates come from the shared table (`regulatedSavings`); an account whose
 * rate is unknown is left out rather than given a wrong one.
 */

import { regulatedSavings } from '@patrimo/contracts';

export interface LivretInterestRow {
  code: string;
  label: string;
  cash: number;
  ratePct: number;
  annualInterest: number;
}

export interface LivretInterestSummary {
  rows: LivretInterestRow[];
  totalCash: number;
  totalAnnualInterest: number;
  /** Weighted average rate across the listed accounts, in %. */
  blendedRatePct: number;
}

interface EnvelopeLike { code: string; label: string; glyph: string; cash: number; value?: number }

export function computeLivretInterest(envelopes: EnvelopeLike[]): LivretInterestSummary {
  const rows: LivretInterestRow[] = envelopes
    .flatMap(({ code, label, glyph, cash, value }) => {
      const ratePct = regulatedSavings({ code, label, glyph })?.ratePct;
      // Un solde saisi à la main n'est pas compté en espèces : tout le livret rapporte.
      const balance = value || cash;
      if (ratePct == null || balance <= 0) return [];
      return [{ code, label, cash: balance, ratePct, annualInterest: Number((balance * ratePct / 100).toFixed(2)) }];
    })
    .sort((a, b) => b.annualInterest - a.annualInterest);

  const totalCash = rows.reduce((a, r) => a + r.cash, 0);
  const totalAnnualInterest = Number(rows.reduce((a, r) => a + r.annualInterest, 0).toFixed(2));
  const blendedRatePct = totalCash > 0
    ? Number(((totalAnnualInterest / totalCash) * 100).toFixed(2))
    : 0;

  return { rows, totalCash, totalAnnualInterest, blendedRatePct };
}
