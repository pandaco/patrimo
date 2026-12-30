import type { PaymentOriginDto } from '@patrimo/contracts';
import { emptyStatement, ParsedStatement, round, StatementLine } from './statement';

/** Un morceau de texte d'un PDF, à sa place sur la page. */
export interface PdfCell {
  page: number;
  x: number;
  y: number;
  text: string;
}

const KEY = 'amundi';
const DATE = /^\d{2}\/\d{2}\/\d{4}$/;
/** Une ligne du tableau tient dans cette demi-hauteur autour de sa date, libellés sur trois lignes compris. */
const ROW_HALF_HEIGHT = 20;
/** Bord gauche de chaque colonne du « Relevé de vos opérations ». */
const COLUMNS = [
  ['date', 0], ['label', 75], ['company', 135], ['plan', 212], ['nature', 268],
  ['support', 302], ['price', 385], ['quantity', 428], ['amount', 472], ['available', 515],
] as const;
type Column = (typeof COLUMNS)[number][0];
type Row = Record<Column, string>;

const number = (raw: string): number => Number(raw.replace(/[€\s]/g, '').replace(',', '.'));
const iso = (date: string): string => date.split('/').reverse().join('-');

export const isAmundi = (text: string): boolean =>
  /Relev[eé] de vos op[eé]rations/i.test(text) && /amundi/i.test(text);

function rowsOf(cells: readonly PdfCell[]): Row[] {
  return cells
    .filter(cell => cell.x < COLUMNS[1][1] && DATE.test(cell.text.trim()))
    .map(anchor => {
      const own = cells
        .filter(cell => cell.page === anchor.page && Math.abs(cell.y - anchor.y) <= ROW_HALF_HEIGHT)
        .sort((first, second) => second.y - first.y || first.x - second.x);
      return Object.fromEntries(COLUMNS.map(([name, left], index) => {
        const right = COLUMNS[index + 1]?.[1] ?? Infinity;
        const text = own.filter(cell => cell.x >= left && cell.x < right).map(cell => cell.text).join(' ');
        return [name, text.replace(/\s+/g, ' ').trim()];
      })) as Row;
    });
}

/** D'où vient l'argent : la fiscalité et le déblocage en dépendent. */
function originOf(label: string): PaymentOriginDto | null {
  if (/abondement/i.test(label)) return 'employer-match';
  if (/suppl[eé]ment d.int[eé]ressement|^int[eé]ressement/i.test(label)) return 'incentive';
  if (/^participation/i.test(label)) return 'profit-sharing';
  if (/partage de la valeur/i.test(label)) return 'value-sharing';
  if (/versement volontaire/i.test(label)) return 'voluntary';
  // Un transfert venu d'un ancien plan : le relevé ne dit pas d'où venaient les sommes.
  return null;
}

export function parseAmundi(cells: readonly PdfCell[]): ParsedStatement {
  const result = emptyStatement();
  result.accounts = [{ key: KEY, bank: 'amundi', label: 'Amundi, épargne salariale' }];

  const add = (line: Partial<StatementLine> & Pick<StatementLine, 'date' | 'type' | 'amount'>) =>
    result.lines.push({
      accountKey: KEY, isin: null, instrumentName: null, quantity: 0, price: null, fees: 0, taxes: 0, ...line,
    });

  const held = new Map<string, number>();
  const written = new Set<string>();
  let repeats = 0;
  let transfers = 0;
  const rows = rowsOf(cells).sort((first, second) => iso(first.date).localeCompare(iso(second.date)));

  for (const row of rows) {
    const date = iso(row.date);
    const quantity = number(row.quantity);
    const amount = Math.abs(number(row.amount));
    const name = row.support;
    const isSwitch = /^arbitrage/i.test(row.label);
    const isRedemption = /^remboursement/i.test(row.label);
    const isTransfer = /^transfert/i.test(row.label);
    const origin = originOf(row.label);

    if (!name || !Number.isFinite(quantity) || !Number.isFinite(amount) || quantity === 0) {
      result.warnings.push(`Amundi : une ligne du ${row.date} n’a pas été lue, à saisir à la main.`);
      continue;
    }
    if (!isSwitch && !isRedemption && !isTransfer && origin === null) {
      result.warnings.push(`Amundi : opération « ${row.label} » du ${row.date} non reconnue, à saisir à la main.`);
      continue;
    }
    // Deux lignes identiques attendent une confirmation, sauf pour la participation : le relevé
    // l'écrit deux fois, et le nombre de parts du site confirme qu'une seule compte.
    const content = Object.values(row).join('|');
    const repeated = written.has(content);
    written.add(content);
    if (repeated && /^participation/i.test(row.label)) continue;
    if (repeated) repeats++;
    const before = held.get(name) ?? 0;
    // Des parts acquises avant le début du relevé : sans leur achat, la sortie fausserait le compte.
    if (quantity < 0 && before + quantity < -0.001) {
      result.warnings.push(
        `Amundi : sortie de ${name} du ${row.date} ignorée, ses parts ont été acquises avant le début du relevé.`,
      );
      continue;
    }
    if (!repeated) held.set(name, before + quantity);

    const availableOn = DATE.test(row.available) ? iso(row.available) : null;
    const units = Math.abs(quantity);
    if (!isSwitch && !isRedemption) {
      if (isTransfer) transfers++;
      add({ date, type: 'DEPOSIT', amount, origin, availableOn, repeated });
    }
    add({
      date,
      type: quantity < 0 ? 'SELL' : 'BUY',
      instrumentName: name,
      quantity: units,
      price: round(number(row.price)),
      amount,
      origin: isSwitch || isRedemption ? null : origin,
      availableOn,
      repeated,
    });
    if (isRedemption) add({ date, type: 'WITHDRAWAL', amount, availableOn });
  }

  if (repeats > 0) {
    result.warnings.push(
      `Amundi : ${repeats} ligne(s) écrites deux fois à l’identique, laissées décochées. ` +
      'Comparer le nombre de parts avec le site avant de les ajouter.',
    );
  }
  if (transfers > 0) {
    result.warnings.push(
      'Amundi : les sommes transférées d’un ancien plan sont comptées à leur valeur au jour du transfert. ' +
      'La plus-value fiscale réelle part des versements d’origine et peut donc être plus élevée.',
    );
  }
  return result;
}
