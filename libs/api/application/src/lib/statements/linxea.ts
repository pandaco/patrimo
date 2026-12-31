import { emptyStatement, ParsedStatement, round, StatementLine } from './statement';

const KEY = 'linxea';

const NUMBER = String.raw`(-?\d[\d ]*,\d+)`;
const DATE = String.raw`(\d{2}/\d{2}/\d{4})`;
const ISIN = /\(([A-Z]{2}[A-Z0-9]{9}\d)\)/;
const OPERATION = new RegExp(String.raw`^(.*?) Date de valeur : ${DATE} Montant brut : ${NUMBER} €$`);
/** Support en unités de compte : montant, valeur de la part, nombre de parts, date. */
const UNITS = new RegExp(String.raw`^(.*?)\s*${NUMBER} € ${NUMBER} € ${NUMBER} ${DATE}$`);
const EURO_FUND = new RegExp(String.raw`^Fonds Euro.*? ${NUMBER} € ${DATE}$`, 'i');
const HELD_UNITS = new RegExp(String.raw`^(.*?)\s*${NUMBER} € ${DATE} ${NUMBER} ${NUMBER} € ${NUMBER} %$`);
const HELD_EURO_FUND = new RegExp(String.raw`^Fonds Euro.*? ${DATE} ${NUMBER} € ${NUMBER} %$`, 'i');

const number = (raw: string): number => Number(raw.replace(/ /g, '').replace(',', '.'));
const iso = (date: string): string => date.split('/').reverse().join('-');

export const isLinxea = (text: string): boolean => /Relevé de Situation/i.test(text) && /LINXEA/i.test(text);

/** Le nom trop long occupe la ligne d'avant, et son code ISIN celle d'après. */
function support(lines: string[], index: number, prefix: string): { name: string; isin: string } | null {
  const text = prefix ? prefix : `${lines[index - 1] ?? ''} ${lines[index + 1] ?? ''}`;
  const isin = ISIN.exec(text)?.[1];
  return isin ? { name: text.replace(ISIN, '').replace(/\(Hedged\)/, '').trim(), isin } : null;
}

/** Le libellé de l'opération dit ce que valent ses lignes : versement, frais, arbitrage ou retrait. */
function kindOf(title: string): 'payment' | 'fee' | 'switch' | 'withdrawal' | null {
  if (/^versement/i.test(title)) return 'payment';
  if (/^frais/i.test(title)) return 'fee';
  if (/^arbitrage/i.test(title)) return 'switch';
  if (/rachat/i.test(title)) return 'withdrawal';
  return null;
}

/**
 * « Relevé de situation » Spirica : les opérations depuis le dernier état annuel.
 * Le fonds euros est le cash du compte (ADR 006), ses lignes ne sont donc pas des achats.
 */
export function parseLinxea(text: string): ParsedStatement {
  const result = emptyStatement();
  result.accounts = [{ key: KEY, bank: 'linxea', label: 'Linxea, assurance vie' }];
  const lines = text.split('\n').map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
  let kind: ReturnType<typeof kindOf> = null;
  let valueDate = '';
  let inOperations = false;

  const add = (line: Partial<StatementLine> & Pick<StatementLine, 'date' | 'type' | 'amount'>) =>
    result.lines.push({
      accountKey: KEY, isin: null, instrumentName: null, quantity: 0, price: null, fees: 0, taxes: 0, ...line,
    });

  lines.forEach((line, index) => {
    if (/DÉTAIL DES OPÉRATIONS/.test(line)) inOperations = true;

    if (!inOperations) {
      const euroFund = HELD_EURO_FUND.exec(line);
      if (euroFund) {
        result.holdings.push({ accountKey: KEY, isin: null, quantity: number(euroFund[2]), unitValue: null, date: iso(euroFund[1]) });
        return;
      }
      const held = HELD_UNITS.exec(line);
      const found = held && support(lines, index, held[1]);
      if (held && found) {
        result.holdings.push({ accountKey: KEY, isin: found.isin, quantity: number(held[4]), unitValue: number(held[2]), date: iso(held[3]) });
      }
      return;
    }

    const operation = OPERATION.exec(line);
    if (operation) {
      const [, title, date, gross] = operation;
      kind = kindOf(title);
      valueDate = iso(date);
      const amount = Math.abs(number(gross));
      if (!kind) result.warnings.push(`Linxea : opération « ${title} » du ${date} non reconnue, à saisir à la main.`);
      if (kind === 'payment') add({ date: valueDate, type: 'DEPOSIT', amount });
      if (kind === 'withdrawal') add({ date: valueDate, type: 'WITHDRAWAL', amount });
      return;
    }

    if (!kind || EURO_FUND.test(line)) return;
    const units = UNITS.exec(line);
    if (!units) return;
    const [, prefix, rawAmount, , rawQuantity, date] = units;
    const found = support(lines, index, prefix);
    if (!found) {
      result.warnings.push(`Linxea : un support sans code ISIN n’a pas été lu, le ${date}.`);
      return;
    }
    const amount = Math.abs(number(rawAmount));
    const quantity = Math.abs(number(rawQuantity));
    add({
      date: iso(date),
      type: number(rawAmount) < 0 ? 'SELL' : 'BUY',
      isin: found.isin,
      instrumentName: found.name,
      quantity,
      price: round(amount / quantity),
      // Des frais prélevés en parts : les parts sortent sans rien verser.
      fees: kind === 'fee' ? amount : 0,
      amount,
    });
  });

  return result;
}
