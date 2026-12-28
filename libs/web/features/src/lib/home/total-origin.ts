import { formatDate } from '../tax/envelope-tax';
import type { WealthSummary } from './wealth-groups';

export interface OriginPart {
  /** Montant sans signe, en euros entiers. */
  amount: number;
  sign: '' | '+' | '−';
  text: string;
}

/** « 1er janvier » cette année, « 12 mars 2025 » sinon. */
export const dayInYear = (day: string, now = new Date()): string =>
  formatDate(day.slice(0, 10)).replace(` ${now.getFullYear()}`, '');

/**
 * D'où vient le total : ce qu'il y avait au début, ce qui a été versé, ce que ça a rapporté.
 * Les arrondis se rattrapent sur l'ouverture, pour que l'addition lue à l'écran tombe juste.
 */
export function totalOrigin(total: Pick<WealthSummary, 'value' | 'contributed' | 'gain'>, openedOn: string, now = new Date()): OriginPart[] {
  const gain = Math.round(total.gain ?? 0);
  let paid = Math.round(total.contributed);
  let opening = Math.round(total.value) - gain - paid;
  if (Math.abs(opening) <= 1) {
    paid += opening;
    opening = 0;
  }
  const parts: { amount: number; text: string }[] = [
    { amount: opening, text: `au ${dayInYear(openedOn, now)}` },
    { amount: paid, text: paid < 0 ? 'retirés' : 'versés' },
    { amount: gain, text: gain < 0 ? 'de moins-value' : 'de plus-value' },
  ].filter(part => part.amount !== 0);
  // Seul, un montant ne ferait que répéter le total.
  if (parts.length < 2) return [];
  return parts.map(({ amount, text }, i) => ({ amount: Math.abs(amount), sign: amount < 0 ? '−' : i > 0 ? '+' : '', text }));
}
